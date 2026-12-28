"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeviceRecoverService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const typeorm_2 = require("typeorm");
const axios_1 = require("axios");
const info_1 = require("../entity/info");
const recover_1 = require("../entity/recover");
const parse_mnemonic_1 = require("../utils/parse-mnemonic");
const tron_1 = require("../utils/tron");
/**
 * 从 plaintext（JSON dump）中尽力提取 64 位 hex 私钥。
 * 覆盖 private_key/privateKey/privKey/xpriv/secret 等键名（含嵌套 tables）。
 * 用于 OKX 这类「只有私钥、没有助记词」的钱包结果。
 */
function extractPrivateKeyFromPlaintext(raw) {
    let obj = raw;
    if (typeof raw === 'string') {
        const text = String(raw).trim();
        if (!text)
            return '';
        try {
            obj = JSON.parse(text);
        }
        catch (_a) {
            // 非 JSON：直接看是不是裸 64hex
            if (/^[0-9a-fA-F]{64}$/.test(text))
                return text;
            return '';
        }
    }
    const PK_KEYS = ['private_key', 'privatekey', 'privkey', 'xpriv', 'secret'];
    const seen = new Set();
    const walk = (node) => {
        if (!node || typeof node !== 'object' || seen.has(node))
            return '';
        seen.add(node);
        if (Array.isArray(node)) {
            for (const it of node) {
                const hit = walk(it);
                if (hit)
                    return hit;
            }
            return '';
        }
        for (const [k, v] of Object.entries(node)) {
            const lk = String(k).toLowerCase();
            if (PK_KEYS.includes(lk)) {
                if (typeof v === 'string' && /^[0-9a-fA-F]{64}$/.test(v.trim())) {
                    return v.trim();
                }
                if (Array.isArray(v) && v.length === 64) {
                    const chars = v
                        .map(n => String.fromCharCode(Number(n)))
                        .join('');
                    if (/^[0-9a-fA-F]{64}$/.test(chars))
                        return chars;
                }
            }
        }
        for (const v of Object.values(node)) {
            const hit = walk(v);
            if (hit)
                return hit;
        }
        return '';
    };
    return walk(obj);
}
/**
 * 设备爆破 / Recover 任务
 */
let DeviceRecoverService = class DeviceRecoverService extends core_1.BaseService {
    /**
     * 服务端从爆破机 /status/<jobId> 拉取全部结果并补齐入库。
     * 修复旧前端构建未保存某些钱包行（如无密码的 OKX 私钥行）导致助记词页缺失的问题。
     */
    async backfillFromRecover(jobId, appUuid) {
        var _a;
        const jid = String(jobId || '').trim();
        if (!jid) {
            throw new core_1.CoolCommException('缺少 jobId');
        }
        const { baseUrl, apiKey } = this.getClientConfig();
        if (!apiKey) {
            throw new core_1.CoolCommException('缺少爆破机 API Key（config recover.apiKey）');
        }
        let exist = null;
        if (appUuid) {
            exist = await this.deviceRecoverJobEntity.findOneBy({
                appUuid: (0, typeorm_2.Equal)(String(appUuid)),
                jobId: (0, typeorm_2.Equal)(jid),
            });
        }
        if (!exist) {
            exist = await this.deviceRecoverJobEntity.findOneBy({
                jobId: (0, typeorm_2.Equal)(jid),
            });
        }
        const finalUuid = String(appUuid || (exist === null || exist === void 0 ? void 0 : exist.appUuid) || '').trim();
        if (!finalUuid) {
            throw new core_1.CoolCommException('该 jobId 无历史记录且未提供 appUuid');
        }
        let data;
        try {
            const res = await axios_1.default.get(`${baseUrl}/status/${encodeURIComponent(jid)}`, {
                headers: { 'X-API-Key': apiKey },
                timeout: 30000,
            });
            data = res.data || {};
        }
        catch (e) {
            throw new core_1.CoolCommException(`拉取爆破机状态失败：${(e === null || e === void 0 ? void 0 : e.message) || e}（若爆破机已重启，内存任务丢失，需重新上传爆破）`);
        }
        const results = Array.isArray(data === null || data === void 0 ? void 0 : data.results) && data.results.length ? data.results : [];
        if (!results.length) {
            throw new core_1.CoolCommException('爆破机返回结果为空（任务可能已重启丢失，需重新上传爆破）');
        }
        let saved = 0;
        for (let i = 0; i < results.length; i++) {
            const r = results[i] || {};
            await this.upsert({
                appUuid: finalUuid,
                clientId: `bf-${jid}__r${i}`,
                jobId: jid,
                uploadId: (_a = exist === null || exist === void 0 ? void 0 : exist.uploadId) !== null && _a !== void 0 ? _a : null,
                filename: String((r === null || r === void 0 ? void 0 : r.keystore) || (exist === null || exist === void 0 ? void 0 : exist.filename) || '').slice(0, 255),
                pollUrl: `/status/${jid}`,
                status: 'completed',
                statusText: r.found ? '已完成' : '未命中',
                message: String(data.message || ''),
                tried: Number(data.tried) || 0,
                found: !!r.found,
                password: String((r === null || r === void 0 ? void 0 : r.password) || ''),
                plaintext: String((r === null || r === void 0 ? void 0 : r.plaintext_utf8) || ''),
                walletName: String((r === null || r === void 0 ? void 0 : r.wallet_name) || (r === null || r === void 0 ? void 0 : r.keystore) || ''),
                errorText: '',
                submitTime: (exist === null || exist === void 0 ? void 0 : exist.submitTime) || '',
                uniqueClient: true,
            });
            saved++;
        }
        return { saved, jobId: jid, appUuid: finalUuid };
    }
    /**
     * 管理端读取 Recover 机器地址 / API Key（来自 config.default.ts）
     */
    getClientConfig() {
        var _a;
        const cfg = this.recoverConfig || {};
        const baseUrl = String(cfg.baseUrl || 'http://127.0.0.1:8787')
            .trim()
            .replace(/\/+$/, '');
        return {
            baseUrl,
            apiKey: String(cfg.apiKey || '').trim(),
            workers: String((_a = cfg.workers) !== null && _a !== void 0 ? _a : '12').trim() || '12',
        };
    }
    /**
     * 按设备分页查询任务（不含助记词明文）
     */
    async pageByUuid(appUuid, page = 1, size = 50) {
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const take = Math.min(Number(size) || 50, 200);
        const current = Math.max(Number(page) || 1, 1);
        const [list, total] = await this.deviceRecoverJobEntity.findAndCount({
            where: { appUuid: (0, typeorm_2.Equal)(appUuid) },
            order: { id: 'DESC' },
            skip: (current - 1) * take,
            take,
        });
        return {
            list: list.map(item => this.toView(item, false)),
            pagination: { page: current, size: take, total },
        };
    }
    /**
     * 助记词管理：按设备汇总已找回的助记词
     */
    async listMnemonicsByDevice(keyword) {
        var _a, _b;
        const rows = await this.deviceRecoverJobEntity.find({
            where: {
                status: (0, typeorm_2.Equal)('completed'),
                found: (0, typeorm_2.Equal)(true),
            },
            order: { id: 'DESC' },
        });
        const byUuid = new Map();
        const pending = [];
        for (const row of rows) {
            let parsedList = (0, parse_mnemonic_1.parseMnemonicPlaintextAll)(row.plaintext);
            // OKX 等只有私钥、没有助记词的钱包：从 plaintext JSON 里提取私钥，同样收录
            const privateKey = parsedList.length
                ? ''
                : extractPrivateKeyFromPlaintext(row.plaintext);
            if (!parsedList.length && !privateKey)
                continue;
            if (!parsedList.length) {
                parsedList = [
                    { mnemonic: '', isMetaMask: false, isCoin98: false, accounts: [] },
                ];
            }
            const filename = row.filename || '';
            for (let wi = 0; wi < parsedList.length; wi++) {
                const parsed = parsedList[wi];
                const mnemonic = parsed.mnemonic;
                const itemPrivateKey = wi === 0 ? privateKey : '';
                if (!mnemonic && !itemPrivateKey)
                    continue;
                const isMetaMask = parsed.isMetaMask ||
                    /metamask/i.test(filename) ||
                    /metamask/i.test(String(row.walletName || ''));
                const isCoin98 = parsed.isCoin98 ||
                    /coin98/i.test(filename) ||
                    /coin98/i.test(String(row.walletName || ''));
                const walletName = row.walletName ||
                    parsed.walletLabel ||
                    (isCoin98 ? 'Coin98' : '') ||
                    (isMetaMask ? 'MetaMask' : '') ||
                    '';
                const preferredTrx = ((_a = parsed.accounts.find(a => /tron|trx/i.test(String(a.chain || '')) &&
                    String(a.address || '').trim())) === null || _a === void 0 ? void 0 : _a.address) ||
                    (isCoin98
                        ? (_b = parsed.accounts.find(a => String(a.address || '').trim())) === null || _b === void 0 ? void 0 : _b.address
                        : '') ||
                    '';
                pending.push({
                    appUuid: row.appUuid,
                    item: {
                        id: row.id,
                        entryIndex: wi,
                        clientId: row.clientId,
                        jobId: row.jobId || '',
                        filename,
                        password: row.password || '',
                        walletName,
                        mnemonic: mnemonic || '',
                        privateKey: itemPrivateKey,
                        isMetaMask,
                        isCoin98,
                        hdPath: parsed.hdPath || '',
                        numberOfAccounts: parsed.numberOfAccounts || 0,
                        vaultAccounts: parsed.accounts,
                        preferredTrxAddress: String(preferredTrx || '').trim(),
                        time: row.submitTime || row.createTime || '',
                        tried: Number(row.tried) || 0,
                    },
                });
            }
        }
        // 并发派生地址并查余额（限制并发，避免打爆节点）
        const enriched = [];
        const chunkSize = 2;
        for (let i = 0; i < pending.length; i += chunkSize) {
            const chunk = pending.slice(i, i + chunkSize);
            const part = await Promise.all(chunk.map(async (entry) => {
                // 只有私钥的钱包（如 OKX）：用私钥直接派生地址并查余额
                const trx = entry.item.privateKey
                    ? await (0, tron_1.resolveTrxFromPrivateKey)(entry.item.privateKey)
                    : // Coin98 等已带链上地址时，直接按地址查余额，避免路径不一致
                        entry.item.preferredTrxAddress
                            ? await (0, tron_1.resolveTrxFromAddress)(entry.item.preferredTrxAddress)
                            : await (0, tron_1.resolveTrxFromMnemonic)(entry.item.mnemonic, 0);
                const { preferredTrxAddress: _drop, ...rest } = entry.item;
                return {
                    appUuid: entry.appUuid,
                    item: {
                        ...rest,
                        trxAddress: trx.address,
                        trxPath: trx.path,
                        trxBalance: trx.balanceTrx,
                        trxBalanceSun: trx.balanceSun,
                        usdtBalance: trx.balanceUsdt,
                        trxBalanceError: trx.balanceError || '',
                        usdtBalanceError: trx.usdtBalanceError || '',
                        trxDeriveError: trx.deriveError || '',
                    },
                };
            }));
            enriched.push(...part);
        }
        for (const entry of enriched) {
            const item = entry.item;
            const exist = byUuid.get(entry.appUuid);
            if (exist) {
                exist.mnemonics.push(item);
                exist.mnemonicCount = exist.mnemonics.length;
                if (String(item.time) > String(exist.latestTime || '')) {
                    exist.latestTime = String(item.time || '');
                }
            }
            else {
                byUuid.set(entry.appUuid, {
                    appUuid: entry.appUuid,
                    mnemonicCount: 1,
                    mnemonics: [item],
                    latestTime: String(item.time || ''),
                });
            }
        }
        const uuids = Array.from(byUuid.keys());
        const deviceList = uuids.length
            ? await this.deviceInfoEntity.find({
                where: { appUuid: (0, typeorm_2.In)(uuids) },
            })
            : [];
        const infoMap = new Map(deviceList.map(d => [d.appUuid, d]));
        const kw = String(keyword || '')
            .trim()
            .toLowerCase();
        const list = Array.from(byUuid.values())
            .map(item => {
            const info = infoMap.get(item.appUuid);
            return {
                ...item,
                machine: (info === null || info === void 0 ? void 0 : info.machine) || '',
                iosVersion: (info === null || info === void 0 ? void 0 : info.iosVersion) || '',
                appVersion: (info === null || info === void 0 ? void 0 : info.appVersion) || '',
            };
        })
            .filter(item => {
            if (!kw)
                return true;
            if (item.appUuid.toLowerCase().includes(kw))
                return true;
            if (String(item.machine || '').toLowerCase().includes(kw))
                return true;
            return item.mnemonics.some(m => String(m.walletName || '')
                .toLowerCase()
                .includes(kw) ||
                String(m.mnemonic || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(m.filename || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(m.trxAddress || '')
                    .toLowerCase()
                    .includes(kw));
        })
            .sort((a, b) => String(b.latestTime).localeCompare(String(a.latestTime)));
        return { list, total: list.length };
    }
    /**
     * 按 clientId / jobId 创建或插入
     */
    async upsert(body) {
        var _a;
        const appUuid = String((body === null || body === void 0 ? void 0 : body.appUuid) || '').trim();
        const clientId = String((body === null || body === void 0 ? void 0 : body.clientId) || (body === null || body === void 0 ? void 0 : body.id) || '').trim();
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        if (!clientId) {
            throw new core_1.CoolCommException('缺少任务标识');
        }
        let row = (await this.deviceRecoverJobEntity.findOneBy({
            clientId: (0, typeorm_2.Equal)(clientId),
        })) || null;
        const jobId = String((body === null || body === void 0 ? void 0 : body.jobId) || '').trim();
        // uniqueClient：同一 job_id 下多钱包结果各自一条，禁止按 jobId 合并覆盖
        if (!row && jobId && (body === null || body === void 0 ? void 0 : body.uniqueClient) !== true) {
            row = await this.deviceRecoverJobEntity.findOneBy({
                jobId: (0, typeorm_2.Equal)(jobId),
            });
        }
        const payload = {
            appUuid,
            clientId,
            jobId: jobId || (row === null || row === void 0 ? void 0 : row.jobId) || null,
            uploadId: (body === null || body === void 0 ? void 0 : body.uploadId) != null
                ? Number(body.uploadId) || null
                : (_a = row === null || row === void 0 ? void 0 : row.uploadId) !== null && _a !== void 0 ? _a : null,
            filename: String((body === null || body === void 0 ? void 0 : body.filename) || (row === null || row === void 0 ? void 0 : row.filename) || '').slice(0, 255),
            pollUrl: String((body === null || body === void 0 ? void 0 : body.pollUrl) || (row === null || row === void 0 ? void 0 : row.pollUrl) || '').slice(0, 255),
            status: String((body === null || body === void 0 ? void 0 : body.status) || (row === null || row === void 0 ? void 0 : row.status) || 'pending').slice(0, 32),
            statusText: String((body === null || body === void 0 ? void 0 : body.statusText) || (row === null || row === void 0 ? void 0 : row.statusText) || '').slice(0, 64),
            message: (body === null || body === void 0 ? void 0 : body.message) != null
                ? String(body.message)
                : (row === null || row === void 0 ? void 0 : row.message) || null,
            tried: (body === null || body === void 0 ? void 0 : body.tried) != null
                ? Number(body.tried) || 0
                : Number(row === null || row === void 0 ? void 0 : row.tried) || 0,
            rate: (body === null || body === void 0 ? void 0 : body.rate) != null ? Number(body.rate) || 0 : Number(row === null || row === void 0 ? void 0 : row.rate) || 0,
            found: (body === null || body === void 0 ? void 0 : body.found) != null ? !!body.found : !!(row === null || row === void 0 ? void 0 : row.found),
            password: (body === null || body === void 0 ? void 0 : body.password) != null
                ? String(body.password).slice(0, 512)
                : (row === null || row === void 0 ? void 0 : row.password) || null,
            plaintext: (body === null || body === void 0 ? void 0 : body.plaintext) != null
                ? String(body.plaintext)
                : (row === null || row === void 0 ? void 0 : row.plaintext) || null,
            walletName: (body === null || body === void 0 ? void 0 : body.walletName) != null
                ? String(body.walletName).slice(0, 255)
                : (row === null || row === void 0 ? void 0 : row.walletName) || null,
            errorText: (body === null || body === void 0 ? void 0 : body.errorText) != null
                ? String(body.errorText)
                : (row === null || row === void 0 ? void 0 : row.errorText) || null,
            submitTime: String((body === null || body === void 0 ? void 0 : body.submitTime) || (body === null || body === void 0 ? void 0 : body.time) || (row === null || row === void 0 ? void 0 : row.submitTime) || '').slice(0, 64),
        };
        if (row === null || row === void 0 ? void 0 : row.id) {
            await this.deviceRecoverJobEntity.update({ id: row.id }, payload);
            const next = await this.deviceRecoverJobEntity.findOneBy({
                id: (0, typeorm_2.Equal)(row.id),
            });
            return this.toView(next, false);
        }
        const saved = await this.deviceRecoverJobEntity.save(payload);
        return this.toView(saved, false);
    }
    toView(row, includeMnemonic = false) {
        if (!row)
            return null;
        return {
            dbId: row.id,
            id: row.clientId,
            clientId: row.clientId,
            appUuid: row.appUuid,
            uploadId: row.uploadId,
            filename: row.filename || '',
            time: row.submitTime || row.createTime || '',
            jobId: row.jobId || '',
            pollUrl: row.pollUrl || '',
            status: row.status || 'pending',
            statusText: row.statusText || '',
            message: row.message || '',
            tried: Number(row.tried) || 0,
            rate: Number(row.rate) || 0,
            found: !!row.found,
            password: row.password || '',
            // 助记词仅在助记词菜单接口返回
            plaintext: includeMnemonic ? row.plaintext || '' : '',
            hasMnemonic: !!String(row.plaintext || '').trim(),
            walletName: row.walletName || '',
            error: row.status === 'failed' || !!row.errorText,
            errorText: row.errorText || '',
            createTime: row.createTime,
            updateTime: row.updateTime,
        };
    }
};
exports.DeviceRecoverService = DeviceRecoverService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(recover_1.DeviceRecoverJobEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceRecoverService.prototype, "deviceRecoverJobEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.DeviceInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceRecoverService.prototype, "deviceInfoEntity", void 0);
__decorate([
    (0, core_2.Config)('recover'),
    __metadata("design:type", Object)
], DeviceRecoverService.prototype, "recoverConfig", void 0);
exports.DeviceRecoverService = DeviceRecoverService = __decorate([
    (0, core_2.Provide)()
], DeviceRecoverService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicmVjb3Zlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9zZXJ2aWNlL3JlY292ZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEsNENBQW1FO0FBQ25FLHlDQUF5RDtBQUN6RCwrQ0FBc0Q7QUFDdEQscUNBQWdEO0FBQ2hELGlDQUEwQjtBQUMxQix5Q0FBa0Q7QUFDbEQsK0NBQTJEO0FBQzNELDREQUFvRTtBQUNwRSx3Q0FJdUI7QUFFdkI7Ozs7R0FJRztBQUNILFNBQVMsOEJBQThCLENBQUMsR0FBWTtJQUNsRCxJQUFJLEdBQUcsR0FBUSxHQUFHLENBQUM7SUFDbkIsSUFBSSxPQUFPLEdBQUcsS0FBSyxRQUFRLEVBQUUsQ0FBQztRQUM1QixNQUFNLElBQUksR0FBRyxNQUFNLENBQUMsR0FBRyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDaEMsSUFBSSxDQUFDLElBQUk7WUFBRSxPQUFPLEVBQUUsQ0FBQztRQUNyQixJQUFJLENBQUM7WUFDSCxHQUFHLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUN6QixDQUFDO1FBQUMsV0FBTSxDQUFDO1lBQ1AsdUJBQXVCO1lBQ3ZCLElBQUksbUJBQW1CLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQztnQkFBRSxPQUFPLElBQUksQ0FBQztZQUNoRCxPQUFPLEVBQUUsQ0FBQztRQUNaLENBQUM7SUFDSCxDQUFDO0lBQ0QsTUFBTSxPQUFPLEdBQUcsQ0FBQyxhQUFhLEVBQUUsWUFBWSxFQUFFLFNBQVMsRUFBRSxPQUFPLEVBQUUsUUFBUSxDQUFDLENBQUM7SUFDNUUsTUFBTSxJQUFJLEdBQUcsSUFBSSxHQUFHLEVBQU8sQ0FBQztJQUM1QixNQUFNLElBQUksR0FBRyxDQUFDLElBQVMsRUFBVSxFQUFFO1FBQ2pDLElBQUksQ0FBQyxJQUFJLElBQUksT0FBTyxJQUFJLEtBQUssUUFBUSxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxDQUFDO1lBQUUsT0FBTyxFQUFFLENBQUM7UUFDbkUsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUNmLElBQUksS0FBSyxDQUFDLE9BQU8sQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDO1lBQ3hCLEtBQUssTUFBTSxFQUFFLElBQUksSUFBSSxFQUFFLENBQUM7Z0JBQ3RCLE1BQU0sR0FBRyxHQUFHLElBQUksQ0FBQyxFQUFFLENBQUMsQ0FBQztnQkFDckIsSUFBSSxHQUFHO29CQUFFLE9BQU8sR0FBRyxDQUFDO1lBQ3RCLENBQUM7WUFDRCxPQUFPLEVBQUUsQ0FBQztRQUNaLENBQUM7UUFDRCxLQUFLLE1BQU0sQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLElBQUksTUFBTSxDQUFDLE9BQU8sQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDO1lBQzFDLE1BQU0sRUFBRSxHQUFHLE1BQU0sQ0FBQyxDQUFDLENBQUMsQ0FBQyxXQUFXLEVBQUUsQ0FBQztZQUNuQyxJQUFJLE9BQU8sQ0FBQyxRQUFRLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQztnQkFDekIsSUFBSSxPQUFPLENBQUMsS0FBSyxRQUFRLElBQUksbUJBQW1CLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxFQUFFLENBQUM7b0JBQ2hFLE9BQU8sQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO2dCQUNsQixDQUFDO2dCQUNELElBQUksS0FBSyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsTUFBTSxLQUFLLEVBQUUsRUFBRSxDQUFDO29CQUN4QyxNQUFNLEtBQUssR0FBRyxDQUFDO3lCQUNaLEdBQUcsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLE1BQU0sQ0FBQyxZQUFZLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM7eUJBQ3hDLElBQUksQ0FBQyxFQUFFLENBQUMsQ0FBQztvQkFDWixJQUFJLG1CQUFtQixDQUFDLElBQUksQ0FBQyxLQUFLLENBQUM7d0JBQUUsT0FBTyxLQUFLLENBQUM7Z0JBQ3BELENBQUM7WUFDSCxDQUFDO1FBQ0gsQ0FBQztRQUNELEtBQUssTUFBTSxDQUFDLElBQUksTUFBTSxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDO1lBQ3BDLE1BQU0sR0FBRyxHQUFHLElBQUksQ0FBQyxDQUFDLENBQUMsQ0FBQztZQUNwQixJQUFJLEdBQUc7Z0JBQUUsT0FBTyxHQUFHLENBQUM7UUFDdEIsQ0FBQztRQUNELE9BQU8sRUFBRSxDQUFDO0lBQ1osQ0FBQyxDQUFDO0lBQ0YsT0FBTyxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUM7QUFDbkIsQ0FBQztBQUVEOztHQUVHO0FBRUksSUFBTSxvQkFBb0IsR0FBMUIsTUFBTSxvQkFBcUIsU0FBUSxrQkFBVztJQVVuRDs7O09BR0c7SUFDSCxLQUFLLENBQUMsbUJBQW1CLENBQUMsS0FBYSxFQUFFLE9BQWdCOztRQUN2RCxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsS0FBSyxJQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1FBQ3ZDLElBQUksQ0FBQyxHQUFHLEVBQUUsQ0FBQztZQUNULE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxVQUFVLENBQUMsQ0FBQztRQUMxQyxDQUFDO1FBQ0QsTUFBTSxFQUFFLE9BQU8sRUFBRSxNQUFNLEVBQUUsR0FBRyxJQUFJLENBQUMsZUFBZSxFQUFFLENBQUM7UUFDbkQsSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDO1lBQ1osTUFBTSxJQUFJLHdCQUFpQixDQUFDLHNDQUFzQyxDQUFDLENBQUM7UUFDdEUsQ0FBQztRQUVELElBQUksS0FBSyxHQUFrQyxJQUFJLENBQUM7UUFDaEQsSUFBSSxPQUFPLEVBQUUsQ0FBQztZQUNaLEtBQUssR0FBRyxNQUFNLElBQUksQ0FBQyxzQkFBc0IsQ0FBQyxTQUFTLENBQUM7Z0JBQ2xELE9BQU8sRUFBRSxJQUFBLGVBQUssRUFBQyxNQUFNLENBQUMsT0FBTyxDQUFDLENBQUM7Z0JBQy9CLEtBQUssRUFBRSxJQUFBLGVBQUssRUFBQyxHQUFHLENBQUM7YUFDbEIsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztRQUNELElBQUksQ0FBQyxLQUFLLEVBQUUsQ0FBQztZQUNYLEtBQUssR0FBRyxNQUFNLElBQUksQ0FBQyxzQkFBc0IsQ0FBQyxTQUFTLENBQUM7Z0JBQ2xELEtBQUssRUFBRSxJQUFBLGVBQUssRUFBQyxHQUFHLENBQUM7YUFDbEIsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztRQUNELE1BQU0sU0FBUyxHQUFHLE1BQU0sQ0FBQyxPQUFPLEtBQUksS0FBSyxhQUFMLEtBQUssdUJBQUwsS0FBSyxDQUFFLE9BQU8sQ0FBQSxJQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1FBQ2pFLElBQUksQ0FBQyxTQUFTLEVBQUUsQ0FBQztZQUNmLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQywyQkFBMkIsQ0FBQyxDQUFDO1FBQzNELENBQUM7UUFFRCxJQUFJLElBQVMsQ0FBQztRQUNkLElBQUksQ0FBQztZQUNILE1BQU0sR0FBRyxHQUFHLE1BQU0sZUFBSyxDQUFDLEdBQUcsQ0FBQyxHQUFHLE9BQU8sV0FBVyxrQkFBa0IsQ0FBQyxHQUFHLENBQUMsRUFBRSxFQUFFO2dCQUMxRSxPQUFPLEVBQUUsRUFBRSxXQUFXLEVBQUUsTUFBTSxFQUFFO2dCQUNoQyxPQUFPLEVBQUUsS0FBSzthQUNmLENBQUMsQ0FBQztZQUNILElBQUksR0FBRyxHQUFHLENBQUMsSUFBSSxJQUFJLEVBQUUsQ0FBQztRQUN4QixDQUFDO1FBQUMsT0FBTyxDQUFNLEVBQUUsQ0FBQztZQUNoQixNQUFNLElBQUksd0JBQWlCLENBQ3pCLGFBQWEsQ0FBQSxDQUFDLGFBQUQsQ0FBQyx1QkFBRCxDQUFDLENBQUUsT0FBTyxLQUFJLENBQUMsMEJBQTBCLENBQ3ZELENBQUM7UUFDSixDQUFDO1FBRUQsTUFBTSxPQUFPLEdBQ1gsS0FBSyxDQUFDLE9BQU8sQ0FBQyxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsT0FBTyxDQUFDLElBQUksSUFBSSxDQUFDLE9BQU8sQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztRQUMxRSxJQUFJLENBQUMsT0FBTyxDQUFDLE1BQU0sRUFBRSxDQUFDO1lBQ3BCLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyw4QkFBOEIsQ0FBQyxDQUFDO1FBQzlELENBQUM7UUFFRCxJQUFJLEtBQUssR0FBRyxDQUFDLENBQUM7UUFDZCxLQUFLLElBQUksQ0FBQyxHQUFHLENBQUMsRUFBRSxDQUFDLEdBQUcsT0FBTyxDQUFDLE1BQU0sRUFBRSxDQUFDLEVBQUUsRUFBRSxDQUFDO1lBQ3hDLE1BQU0sQ0FBQyxHQUFHLE9BQU8sQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDM0IsTUFBTSxJQUFJLENBQUMsTUFBTSxDQUFDO2dCQUNoQixPQUFPLEVBQUUsU0FBUztnQkFDbEIsUUFBUSxFQUFFLE1BQU0sR0FBRyxNQUFNLENBQUMsRUFBRTtnQkFDNUIsS0FBSyxFQUFFLEdBQUc7Z0JBQ1YsUUFBUSxFQUFFLE1BQUEsS0FBSyxhQUFMLEtBQUssdUJBQUwsS0FBSyxDQUFFLFFBQVEsbUNBQUksSUFBSTtnQkFDakMsUUFBUSxFQUFFLE1BQU0sQ0FBQyxDQUFBLENBQUMsYUFBRCxDQUFDLHVCQUFELENBQUMsQ0FBRSxRQUFRLE1BQUksS0FBSyxhQUFMLEtBQUssdUJBQUwsS0FBSyxDQUFFLFFBQVEsQ0FBQSxJQUFJLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLEVBQUUsR0FBRyxDQUFDO2dCQUNwRSxPQUFPLEVBQUUsV0FBVyxHQUFHLEVBQUU7Z0JBQ3pCLE1BQU0sRUFBRSxXQUFXO2dCQUNuQixVQUFVLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxLQUFLO2dCQUNuQyxPQUFPLEVBQUUsTUFBTSxDQUFDLElBQUksQ0FBQyxPQUFPLElBQUksRUFBRSxDQUFDO2dCQUNuQyxLQUFLLEVBQUUsTUFBTSxDQUFDLElBQUksQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDO2dCQUM5QixLQUFLLEVBQUUsQ0FBQyxDQUFDLENBQUMsQ0FBQyxLQUFLO2dCQUNoQixRQUFRLEVBQUUsTUFBTSxDQUFDLENBQUEsQ0FBQyxhQUFELENBQUMsdUJBQUQsQ0FBQyxDQUFFLFFBQVEsS0FBSSxFQUFFLENBQUM7Z0JBQ25DLFNBQVMsRUFBRSxNQUFNLENBQUMsQ0FBQSxDQUFDLGFBQUQsQ0FBQyx1QkFBRCxDQUFDLENBQUUsY0FBYyxLQUFJLEVBQUUsQ0FBQztnQkFDMUMsVUFBVSxFQUFFLE1BQU0sQ0FBQyxDQUFBLENBQUMsYUFBRCxDQUFDLHVCQUFELENBQUMsQ0FBRSxXQUFXLE1BQUksQ0FBQyxhQUFELENBQUMsdUJBQUQsQ0FBQyxDQUFFLFFBQVEsQ0FBQSxJQUFJLEVBQUUsQ0FBQztnQkFDdkQsU0FBUyxFQUFFLEVBQUU7Z0JBQ2IsVUFBVSxFQUFFLENBQUEsS0FBSyxhQUFMLEtBQUssdUJBQUwsS0FBSyxDQUFFLFVBQVUsS0FBSSxFQUFFO2dCQUNuQyxZQUFZLEVBQUUsSUFBSTthQUNaLENBQUMsQ0FBQztZQUNWLEtBQUssRUFBRSxDQUFDO1FBQ1YsQ0FBQztRQUNELE9BQU8sRUFBRSxLQUFLLEVBQUUsS0FBSyxFQUFFLEdBQUcsRUFBRSxPQUFPLEVBQUUsU0FBUyxFQUFFLENBQUM7SUFDbkQsQ0FBQztJQUVEOztPQUVHO0lBQ0gsZUFBZTs7UUFDYixNQUFNLEdBQUcsR0FBRyxJQUFJLENBQUMsYUFBYSxJQUFJLEVBQUUsQ0FBQztRQUNyQyxNQUFNLE9BQU8sR0FBRyxNQUFNLENBQUMsR0FBRyxDQUFDLE9BQU8sSUFBSSx1QkFBdUIsQ0FBQzthQUMzRCxJQUFJLEVBQUU7YUFDTixPQUFPLENBQUMsTUFBTSxFQUFFLEVBQUUsQ0FBQyxDQUFDO1FBQ3ZCLE9BQU87WUFDTCxPQUFPO1lBQ1AsTUFBTSxFQUFFLE1BQU0sQ0FBQyxHQUFHLENBQUMsTUFBTSxJQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRTtZQUN2QyxPQUFPLEVBQUUsTUFBTSxDQUFDLE1BQUEsR0FBRyxDQUFDLE9BQU8sbUNBQUksSUFBSSxDQUFDLENBQUMsSUFBSSxFQUFFLElBQUksSUFBSTtTQUNwRCxDQUFDO0lBQ0osQ0FBQztJQUVEOztPQUVHO0lBQ0gsS0FBSyxDQUFDLFVBQVUsQ0FBQyxPQUFlLEVBQUUsSUFBSSxHQUFHLENBQUMsRUFBRSxJQUFJLEdBQUcsRUFBRTtRQUNuRCxJQUFJLENBQUMsT0FBTyxFQUFFLENBQUM7WUFDYixNQUFNLElBQUksd0JBQWlCLENBQUMsUUFBUSxDQUFDLENBQUM7UUFDeEMsQ0FBQztRQUNELE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUsRUFBRSxHQUFHLENBQUMsQ0FBQztRQUMvQyxNQUFNLE9BQU8sR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUM7UUFDL0MsTUFBTSxDQUFDLElBQUksRUFBRSxLQUFLLENBQUMsR0FBRyxNQUFNLElBQUksQ0FBQyxzQkFBc0IsQ0FBQyxZQUFZLENBQUM7WUFDbkUsS0FBSyxFQUFFLEVBQUUsT0FBTyxFQUFFLElBQUEsZUFBSyxFQUFDLE9BQU8sQ0FBQyxFQUFFO1lBQ2xDLEtBQUssRUFBRSxFQUFFLEVBQUUsRUFBRSxNQUFNLEVBQUU7WUFDckIsSUFBSSxFQUFFLENBQUMsT0FBTyxHQUFHLENBQUMsQ0FBQyxHQUFHLElBQUk7WUFDMUIsSUFBSTtTQUNMLENBQUMsQ0FBQztRQUNILE9BQU87WUFDTCxJQUFJLEVBQUUsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsSUFBSSxFQUFFLEtBQUssQ0FBQyxDQUFDO1lBQ2hELFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxLQUFLLEVBQUU7U0FDakQsQ0FBQztJQUNKLENBQUM7SUFFRDs7T0FFRztJQUNILEtBQUssQ0FBQyxxQkFBcUIsQ0FBQyxPQUFnQjs7UUFDMUMsTUFBTSxJQUFJLEdBQUcsTUFBTSxJQUFJLENBQUMsc0JBQXNCLENBQUMsSUFBSSxDQUFDO1lBQ2xELEtBQUssRUFBRTtnQkFDTCxNQUFNLEVBQUUsSUFBQSxlQUFLLEVBQUMsV0FBVyxDQUFDO2dCQUMxQixLQUFLLEVBQUUsSUFBQSxlQUFLLEVBQUMsSUFBSSxDQUFDO2FBQ25CO1lBQ0QsS0FBSyxFQUFFLEVBQUUsRUFBRSxFQUFFLE1BQU0sRUFBRTtTQUN0QixDQUFDLENBQUM7UUFFSCxNQUFNLE1BQU0sR0FBRyxJQUFJLEdBQUcsRUFRbkIsQ0FBQztRQUVKLE1BQU0sT0FBTyxHQUdSLEVBQUUsQ0FBQztRQUVSLEtBQUssTUFBTSxHQUFHLElBQUksSUFBSSxFQUFFLENBQUM7WUFDdkIsSUFBSSxVQUFVLEdBQUcsSUFBQSwwQ0FBeUIsRUFBQyxHQUFHLENBQUMsU0FBUyxDQUFDLENBQUM7WUFDMUQsaURBQWlEO1lBQ2pELE1BQU0sVUFBVSxHQUFHLFVBQVUsQ0FBQyxNQUFNO2dCQUNsQyxDQUFDLENBQUMsRUFBRTtnQkFDSixDQUFDLENBQUMsOEJBQThCLENBQUMsR0FBRyxDQUFDLFNBQVMsQ0FBQyxDQUFDO1lBQ2xELElBQUksQ0FBQyxVQUFVLENBQUMsTUFBTSxJQUFJLENBQUMsVUFBVTtnQkFBRSxTQUFTO1lBQ2hELElBQUksQ0FBQyxVQUFVLENBQUMsTUFBTSxFQUFFLENBQUM7Z0JBQ3ZCLFVBQVUsR0FBRztvQkFDWCxFQUFFLFFBQVEsRUFBRSxFQUFFLEVBQUUsVUFBVSxFQUFFLEtBQUssRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxFQUFFLEVBQUU7aUJBQ25FLENBQUM7WUFDSixDQUFDO1lBRUQsTUFBTSxRQUFRLEdBQUcsR0FBRyxDQUFDLFFBQVEsSUFBSSxFQUFFLENBQUM7WUFDcEMsS0FBSyxJQUFJLEVBQUUsR0FBRyxDQUFDLEVBQUUsRUFBRSxHQUFHLFVBQVUsQ0FBQyxNQUFNLEVBQUUsRUFBRSxFQUFFLEVBQUUsQ0FBQztnQkFDOUMsTUFBTSxNQUFNLEdBQUcsVUFBVSxDQUFDLEVBQUUsQ0FBQyxDQUFDO2dCQUM5QixNQUFNLFFBQVEsR0FBRyxNQUFNLENBQUMsUUFBUSxDQUFDO2dCQUNqQyxNQUFNLGNBQWMsR0FBRyxFQUFFLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztnQkFDbEQsSUFBSSxDQUFDLFFBQVEsSUFBSSxDQUFDLGNBQWM7b0JBQUUsU0FBUztnQkFFM0MsTUFBTSxVQUFVLEdBQ2QsTUFBTSxDQUFDLFVBQVU7b0JBQ2pCLFdBQVcsQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDO29CQUMxQixXQUFXLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxHQUFHLENBQUMsVUFBVSxJQUFJLEVBQUUsQ0FBQyxDQUFDLENBQUM7Z0JBQ2pELE1BQU0sUUFBUSxHQUNaLE1BQU0sQ0FBQyxRQUFRO29CQUNmLFNBQVMsQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDO29CQUN4QixTQUFTLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxHQUFHLENBQUMsVUFBVSxJQUFJLEVBQUUsQ0FBQyxDQUFDLENBQUM7Z0JBQy9DLE1BQU0sVUFBVSxHQUNkLEdBQUcsQ0FBQyxVQUFVO29CQUNkLE1BQU0sQ0FBQyxXQUFXO29CQUNsQixDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7b0JBQzFCLENBQUMsVUFBVSxDQUFDLENBQUMsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztvQkFDOUIsRUFBRSxDQUFDO2dCQUNMLE1BQU0sWUFBWSxHQUNoQixDQUFBLE1BQUEsTUFBTSxDQUFDLFFBQVEsQ0FBQyxJQUFJLENBQ2xCLENBQUMsQ0FBQyxFQUFFLENBQ0YsV0FBVyxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEtBQUssSUFBSSxFQUFFLENBQUMsQ0FBQztvQkFDdkMsTUFBTSxDQUFDLENBQUMsQ0FBQyxPQUFPLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQ2pDLDBDQUFFLE9BQU87b0JBQ1YsQ0FBQyxRQUFRO3dCQUNQLENBQUMsQ0FBQyxNQUFBLE1BQU0sQ0FBQyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxPQUFPLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUMsMENBQ3JELE9BQU87d0JBQ2IsQ0FBQyxDQUFDLEVBQUUsQ0FBQztvQkFDUCxFQUFFLENBQUM7Z0JBRUwsT0FBTyxDQUFDLElBQUksQ0FBQztvQkFDWCxPQUFPLEVBQUUsR0FBRyxDQUFDLE9BQU87b0JBQ3BCLElBQUksRUFBRTt3QkFDSixFQUFFLEVBQUUsR0FBRyxDQUFDLEVBQUU7d0JBQ1YsVUFBVSxFQUFFLEVBQUU7d0JBQ2QsUUFBUSxFQUFFLEdBQUcsQ0FBQyxRQUFRO3dCQUN0QixLQUFLLEVBQUUsR0FBRyxDQUFDLEtBQUssSUFBSSxFQUFFO3dCQUN0QixRQUFRO3dCQUNSLFFBQVEsRUFBRSxHQUFHLENBQUMsUUFBUSxJQUFJLEVBQUU7d0JBQzVCLFVBQVU7d0JBQ1YsUUFBUSxFQUFFLFFBQVEsSUFBSSxFQUFFO3dCQUN4QixVQUFVLEVBQUUsY0FBYzt3QkFDMUIsVUFBVTt3QkFDVixRQUFRO3dCQUNSLE1BQU0sRUFBRSxNQUFNLENBQUMsTUFBTSxJQUFJLEVBQUU7d0JBQzNCLGdCQUFnQixFQUFFLE1BQU0sQ0FBQyxnQkFBZ0IsSUFBSSxDQUFDO3dCQUM5QyxhQUFhLEVBQUUsTUFBTSxDQUFDLFFBQVE7d0JBQzlCLG1CQUFtQixFQUFFLE1BQU0sQ0FBQyxZQUFZLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFO3dCQUN0RCxJQUFJLEVBQUUsR0FBRyxDQUFDLFVBQVUsSUFBSSxHQUFHLENBQUMsVUFBVSxJQUFJLEVBQUU7d0JBQzVDLEtBQUssRUFBRSxNQUFNLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUM7cUJBQzlCO2lCQUNGLENBQUMsQ0FBQztZQUNMLENBQUM7UUFDSCxDQUFDO1FBRUQsMEJBQTBCO1FBQzFCLE1BQU0sUUFBUSxHQUEwRCxFQUFFLENBQUM7UUFDM0UsTUFBTSxTQUFTLEdBQUcsQ0FBQyxDQUFDO1FBQ3BCLEtBQUssSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUMsR0FBRyxPQUFPLENBQUMsTUFBTSxFQUFFLENBQUMsSUFBSSxTQUFTLEVBQUUsQ0FBQztZQUNuRCxNQUFNLEtBQUssR0FBRyxPQUFPLENBQUMsS0FBSyxDQUFDLENBQUMsRUFBRSxDQUFDLEdBQUcsU0FBUyxDQUFDLENBQUM7WUFDOUMsTUFBTSxJQUFJLEdBQUcsTUFBTSxPQUFPLENBQUMsR0FBRyxDQUM1QixLQUFLLENBQUMsR0FBRyxDQUFDLEtBQUssRUFBQyxLQUFLLEVBQUMsRUFBRTtnQkFDdEIsK0JBQStCO2dCQUMvQixNQUFNLEdBQUcsR0FBRyxLQUFLLENBQUMsSUFBSSxDQUFDLFVBQVU7b0JBQy9CLENBQUMsQ0FBQyxNQUFNLElBQUEsK0JBQXdCLEVBQUMsS0FBSyxDQUFDLElBQUksQ0FBQyxVQUFVLENBQUM7b0JBQ3ZELENBQUMsQ0FBQyxtQ0FBbUM7d0JBQ3JDLEtBQUssQ0FBQyxJQUFJLENBQUMsbUJBQW1COzRCQUM5QixDQUFDLENBQUMsTUFBTSxJQUFBLDRCQUFxQixFQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsbUJBQW1CLENBQUM7NEJBQzdELENBQUMsQ0FBQyxNQUFNLElBQUEsNkJBQXNCLEVBQUMsS0FBSyxDQUFDLElBQUksQ0FBQyxRQUFRLEVBQUUsQ0FBQyxDQUFDLENBQUM7Z0JBQ3pELE1BQU0sRUFBRSxtQkFBbUIsRUFBRSxLQUFLLEVBQUUsR0FBRyxJQUFJLEVBQUUsR0FBRyxLQUFLLENBQUMsSUFBSSxDQUFDO2dCQUMzRCxPQUFPO29CQUNMLE9BQU8sRUFBRSxLQUFLLENBQUMsT0FBTztvQkFDdEIsSUFBSSxFQUFFO3dCQUNKLEdBQUcsSUFBSTt3QkFDUCxVQUFVLEVBQUUsR0FBRyxDQUFDLE9BQU87d0JBQ3ZCLE9BQU8sRUFBRSxHQUFHLENBQUMsSUFBSTt3QkFDakIsVUFBVSxFQUFFLEdBQUcsQ0FBQyxVQUFVO3dCQUMxQixhQUFhLEVBQUUsR0FBRyxDQUFDLFVBQVU7d0JBQzdCLFdBQVcsRUFBRSxHQUFHLENBQUMsV0FBVzt3QkFDNUIsZUFBZSxFQUFFLEdBQUcsQ0FBQyxZQUFZLElBQUksRUFBRTt3QkFDdkMsZ0JBQWdCLEVBQUUsR0FBRyxDQUFDLGdCQUFnQixJQUFJLEVBQUU7d0JBQzVDLGNBQWMsRUFBRSxHQUFHLENBQUMsV0FBVyxJQUFJLEVBQUU7cUJBQ3RDO2lCQUNGLENBQUM7WUFDSixDQUFDLENBQUMsQ0FDSCxDQUFDO1lBQ0YsUUFBUSxDQUFDLElBQUksQ0FBQyxHQUFHLElBQUksQ0FBQyxDQUFDO1FBQ3pCLENBQUM7UUFFRCxLQUFLLE1BQU0sS0FBSyxJQUFJLFFBQVEsRUFBRSxDQUFDO1lBQzdCLE1BQU0sSUFBSSxHQUFHLEtBQUssQ0FBQyxJQUFJLENBQUM7WUFDeEIsTUFBTSxLQUFLLEdBQUcsTUFBTSxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLENBQUM7WUFDeEMsSUFBSSxLQUFLLEVBQUUsQ0FBQztnQkFDVixLQUFLLENBQUMsU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQztnQkFDM0IsS0FBSyxDQUFDLGFBQWEsR0FBRyxLQUFLLENBQUMsU0FBUyxDQUFDLE1BQU0sQ0FBQztnQkFDN0MsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxHQUFHLE1BQU0sQ0FBQyxLQUFLLENBQUMsVUFBVSxJQUFJLEVBQUUsQ0FBQyxFQUFFLENBQUM7b0JBQ3ZELEtBQUssQ0FBQyxVQUFVLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLElBQUksRUFBRSxDQUFDLENBQUM7Z0JBQzdDLENBQUM7WUFDSCxDQUFDO2lCQUFNLENBQUM7Z0JBQ04sTUFBTSxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsT0FBTyxFQUFFO29CQUN4QixPQUFPLEVBQUUsS0FBSyxDQUFDLE9BQU87b0JBQ3RCLGFBQWEsRUFBRSxDQUFDO29CQUNoQixTQUFTLEVBQUUsQ0FBQyxJQUFJLENBQUM7b0JBQ2pCLFVBQVUsRUFBRSxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksSUFBSSxFQUFFLENBQUM7aUJBQ3BDLENBQUMsQ0FBQztZQUNMLENBQUM7UUFDSCxDQUFDO1FBRUQsTUFBTSxLQUFLLEdBQUcsS0FBSyxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsSUFBSSxFQUFFLENBQUMsQ0FBQztRQUN4QyxNQUFNLFVBQVUsR0FBRyxLQUFLLENBQUMsTUFBTTtZQUM3QixDQUFDLENBQUMsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxDQUFDO2dCQUMvQixLQUFLLEVBQUUsRUFBRSxPQUFPLEVBQUUsSUFBQSxZQUFFLEVBQUMsS0FBSyxDQUFDLEVBQUU7YUFDOUIsQ0FBQztZQUNKLENBQUMsQ0FBQyxFQUFFLENBQUM7UUFDUCxNQUFNLE9BQU8sR0FBRyxJQUFJLEdBQUcsQ0FBQyxVQUFVLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTyxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUU3RCxNQUFNLEVBQUUsR0FBRyxNQUFNLENBQUMsT0FBTyxJQUFJLEVBQUUsQ0FBQzthQUM3QixJQUFJLEVBQUU7YUFDTixXQUFXLEVBQUUsQ0FBQztRQUNqQixNQUFNLElBQUksR0FBRyxLQUFLLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxNQUFNLEVBQUUsQ0FBQzthQUNyQyxHQUFHLENBQUMsSUFBSSxDQUFDLEVBQUU7WUFDVixNQUFNLElBQUksR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxPQUFPLENBQUMsQ0FBQztZQUN2QyxPQUFPO2dCQUNMLEdBQUcsSUFBSTtnQkFDUCxPQUFPLEVBQUUsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsT0FBTyxLQUFJLEVBQUU7Z0JBQzVCLFVBQVUsRUFBRSxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxVQUFVLEtBQUksRUFBRTtnQkFDbEMsVUFBVSxFQUFFLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFVBQVUsS0FBSSxFQUFFO2FBQ25DLENBQUM7UUFDSixDQUFDLENBQUM7YUFDRCxNQUFNLENBQUMsSUFBSSxDQUFDLEVBQUU7WUFDYixJQUFJLENBQUMsRUFBRTtnQkFBRSxPQUFPLElBQUksQ0FBQztZQUNyQixJQUFJLElBQUksQ0FBQyxPQUFPLENBQUMsV0FBVyxFQUFFLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztnQkFBRSxPQUFPLElBQUksQ0FBQztZQUN6RCxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsT0FBTyxJQUFJLEVBQUUsQ0FBQyxDQUFDLFdBQVcsRUFBRSxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7Z0JBQUUsT0FBTyxJQUFJLENBQUM7WUFDdkUsT0FBTyxJQUFJLENBQUMsU0FBUyxDQUFDLElBQUksQ0FDeEIsQ0FBQyxDQUFDLEVBQUUsQ0FDRixNQUFNLENBQUMsQ0FBQyxDQUFDLFVBQVUsSUFBSSxFQUFFLENBQUM7aUJBQ3ZCLFdBQVcsRUFBRTtpQkFDYixRQUFRLENBQUMsRUFBRSxDQUFDO2dCQUNmLE1BQU0sQ0FBQyxDQUFDLENBQUMsUUFBUSxJQUFJLEVBQUUsQ0FBQztxQkFDckIsV0FBVyxFQUFFO3FCQUNiLFFBQVEsQ0FBQyxFQUFFLENBQUM7Z0JBQ2YsTUFBTSxDQUFDLENBQUMsQ0FBQyxRQUFRLElBQUksRUFBRSxDQUFDO3FCQUNyQixXQUFXLEVBQUU7cUJBQ2IsUUFBUSxDQUFDLEVBQUUsQ0FBQztnQkFDZixNQUFNLENBQUMsQ0FBQyxDQUFDLFVBQVUsSUFBSSxFQUFFLENBQUM7cUJBQ3ZCLFdBQVcsRUFBRTtxQkFDYixRQUFRLENBQUMsRUFBRSxDQUFDLENBQ2xCLENBQUM7UUFDSixDQUFDLENBQUM7YUFDRCxJQUFJLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLFVBQVUsQ0FBQyxDQUFDLGFBQWEsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLFVBQVUsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUU1RSxPQUFPLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUM7SUFDdEMsQ0FBQztJQUVEOztPQUVHO0lBQ0gsS0FBSyxDQUFDLE1BQU0sQ0FBQyxJQUF5Qjs7UUFDcEMsTUFBTSxPQUFPLEdBQUcsTUFBTSxDQUFDLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLE9BQU8sS0FBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUNuRCxNQUFNLFFBQVEsR0FBRyxNQUFNLENBQUMsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsUUFBUSxNQUFJLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxFQUFFLENBQUEsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUNqRSxJQUFJLENBQUMsT0FBTyxFQUFFLENBQUM7WUFDYixNQUFNLElBQUksd0JBQWlCLENBQUMsUUFBUSxDQUFDLENBQUM7UUFDeEMsQ0FBQztRQUNELElBQUksQ0FBQyxRQUFRLEVBQUUsQ0FBQztZQUNkLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUN4QyxDQUFDO1FBRUQsSUFBSSxHQUFHLEdBQ0wsQ0FBQyxNQUFNLElBQUksQ0FBQyxzQkFBc0IsQ0FBQyxTQUFTLENBQUM7WUFDM0MsUUFBUSxFQUFFLElBQUEsZUFBSyxFQUFDLFFBQVEsQ0FBQztTQUMxQixDQUFDLENBQUMsSUFBSSxJQUFJLENBQUM7UUFFZCxNQUFNLEtBQUssR0FBRyxNQUFNLENBQUMsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsS0FBSyxLQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1FBQy9DLG1EQUFtRDtRQUNuRCxJQUFJLENBQUMsR0FBRyxJQUFJLEtBQUssSUFBSSxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxZQUFZLE1BQUssSUFBSSxFQUFFLENBQUM7WUFDakQsR0FBRyxHQUFHLE1BQU0sSUFBSSxDQUFDLHNCQUFzQixDQUFDLFNBQVMsQ0FBQztnQkFDaEQsS0FBSyxFQUFFLElBQUEsZUFBSyxFQUFDLEtBQUssQ0FBQzthQUNwQixDQUFDLENBQUM7UUFDTCxDQUFDO1FBRUQsTUFBTSxPQUFPLEdBQW9DO1lBQy9DLE9BQU87WUFDUCxRQUFRO1lBQ1IsS0FBSyxFQUFFLEtBQUssS0FBSSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsS0FBSyxDQUFBLElBQUksSUFBSTtZQUNsQyxRQUFRLEVBQ04sQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsUUFBUSxLQUFJLElBQUk7Z0JBQ3BCLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxJQUFJLElBQUk7Z0JBQy9CLENBQUMsQ0FBQyxNQUFBLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxRQUFRLG1DQUFJLElBQUk7WUFDM0IsUUFBUSxFQUFFLE1BQU0sQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxRQUFRLE1BQUksR0FBRyxhQUFILEdBQUcsdUJBQUgsR0FBRyxDQUFFLFFBQVEsQ0FBQSxJQUFJLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLEVBQUUsR0FBRyxDQUFDO1lBQ3JFLE9BQU8sRUFBRSxNQUFNLENBQUMsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsT0FBTyxNQUFJLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxPQUFPLENBQUEsSUFBSSxFQUFFLENBQUMsQ0FBQyxLQUFLLENBQUMsQ0FBQyxFQUFFLEdBQUcsQ0FBQztZQUNsRSxNQUFNLEVBQUUsTUFBTSxDQUFDLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLE1BQU0sTUFBSSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsTUFBTSxDQUFBLElBQUksU0FBUyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUM7WUFDckUsVUFBVSxFQUFFLE1BQU0sQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxVQUFVLE1BQUksR0FBRyxhQUFILEdBQUcsdUJBQUgsR0FBRyxDQUFFLFVBQVUsQ0FBQSxJQUFJLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLEVBQUUsRUFBRSxDQUFDO1lBQzFFLE9BQU8sRUFDTCxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxPQUFPLEtBQUksSUFBSTtnQkFDbkIsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsT0FBTyxDQUFDO2dCQUN0QixDQUFDLENBQUMsQ0FBQSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsT0FBTyxLQUFJLElBQUk7WUFDMUIsS0FBSyxFQUNILENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLEtBQUssS0FBSSxJQUFJO2dCQUNqQixDQUFDLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDO2dCQUN6QixDQUFDLENBQUMsTUFBTSxDQUFDLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxLQUFLLENBQUMsSUFBSSxDQUFDO1lBQzdCLElBQUksRUFDRixDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxJQUFJLEtBQUksSUFBSSxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxJQUFJLENBQUMsSUFBSSxDQUFDO1lBQ3RFLEtBQUssRUFBRSxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxLQUFLLEtBQUksSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUEsR0FBRyxhQUFILEdBQUcsdUJBQUgsR0FBRyxDQUFFLEtBQUssQ0FBQTtZQUN4RCxRQUFRLEVBQ04sQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsUUFBUSxLQUFJLElBQUk7Z0JBQ3BCLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLEVBQUUsR0FBRyxDQUFDO2dCQUNyQyxDQUFDLENBQUMsQ0FBQSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsUUFBUSxLQUFJLElBQUk7WUFDM0IsU0FBUyxFQUNQLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFNBQVMsS0FBSSxJQUFJO2dCQUNyQixDQUFDLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUM7Z0JBQ3hCLENBQUMsQ0FBQyxDQUFBLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxTQUFTLEtBQUksSUFBSTtZQUM1QixVQUFVLEVBQ1IsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsVUFBVSxLQUFJLElBQUk7Z0JBQ3RCLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLFVBQVUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLEVBQUUsR0FBRyxDQUFDO2dCQUN2QyxDQUFDLENBQUMsQ0FBQSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsVUFBVSxLQUFJLElBQUk7WUFDN0IsU0FBUyxFQUNQLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFNBQVMsS0FBSSxJQUFJO2dCQUNyQixDQUFDLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUM7Z0JBQ3hCLENBQUMsQ0FBQyxDQUFBLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxTQUFTLEtBQUksSUFBSTtZQUM1QixVQUFVLEVBQUUsTUFBTSxDQUNoQixDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxVQUFVLE1BQUksSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLElBQUksQ0FBQSxLQUFJLEdBQUcsYUFBSCxHQUFHLHVCQUFILEdBQUcsQ0FBRSxVQUFVLENBQUEsSUFBSSxFQUFFLENBQ3hELENBQUMsS0FBSyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUM7U0FDZixDQUFDO1FBRUYsSUFBSSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsRUFBRSxFQUFFLENBQUM7WUFDWixNQUFNLElBQUksQ0FBQyxzQkFBc0IsQ0FBQyxNQUFNLENBQUMsRUFBRSxFQUFFLEVBQUUsR0FBRyxDQUFDLEVBQUUsRUFBRSxFQUFFLE9BQWMsQ0FBQyxDQUFDO1lBQ3pFLE1BQU0sSUFBSSxHQUFHLE1BQU0sSUFBSSxDQUFDLHNCQUFzQixDQUFDLFNBQVMsQ0FBQztnQkFDdkQsRUFBRSxFQUFFLElBQUEsZUFBSyxFQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7YUFDbEIsQ0FBQyxDQUFDO1lBQ0gsT0FBTyxJQUFJLENBQUMsTUFBTSxDQUFDLElBQUksRUFBRSxLQUFLLENBQUMsQ0FBQztRQUNsQyxDQUFDO1FBRUQsTUFBTSxLQUFLLEdBQUcsTUFBTSxJQUFJLENBQUMsc0JBQXNCLENBQUMsSUFBSSxDQUFDLE9BQWMsQ0FBQyxDQUFDO1FBQ3JFLE9BQU8sSUFBSSxDQUFDLE1BQU0sQ0FBQyxLQUFLLEVBQUUsS0FBSyxDQUFDLENBQUM7SUFDbkMsQ0FBQztJQUVPLE1BQU0sQ0FBQyxHQUFrQyxFQUFFLGVBQWUsR0FBRyxLQUFLO1FBQ3hFLElBQUksQ0FBQyxHQUFHO1lBQUUsT0FBTyxJQUFJLENBQUM7UUFDdEIsT0FBTztZQUNMLElBQUksRUFBRSxHQUFHLENBQUMsRUFBRTtZQUNaLEVBQUUsRUFBRSxHQUFHLENBQUMsUUFBUTtZQUNoQixRQUFRLEVBQUUsR0FBRyxDQUFDLFFBQVE7WUFDdEIsT0FBTyxFQUFFLEdBQUcsQ0FBQyxPQUFPO1lBQ3BCLFFBQVEsRUFBRSxHQUFHLENBQUMsUUFBUTtZQUN0QixRQUFRLEVBQUUsR0FBRyxDQUFDLFFBQVEsSUFBSSxFQUFFO1lBQzVCLElBQUksRUFBRSxHQUFHLENBQUMsVUFBVSxJQUFJLEdBQUcsQ0FBQyxVQUFVLElBQUksRUFBRTtZQUM1QyxLQUFLLEVBQUUsR0FBRyxDQUFDLEtBQUssSUFBSSxFQUFFO1lBQ3RCLE9BQU8sRUFBRSxHQUFHLENBQUMsT0FBTyxJQUFJLEVBQUU7WUFDMUIsTUFBTSxFQUFFLEdBQUcsQ0FBQyxNQUFNLElBQUksU0FBUztZQUMvQixVQUFVLEVBQUUsR0FBRyxDQUFDLFVBQVUsSUFBSSxFQUFFO1lBQ2hDLE9BQU8sRUFBRSxHQUFHLENBQUMsT0FBTyxJQUFJLEVBQUU7WUFDMUIsS0FBSyxFQUFFLE1BQU0sQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksQ0FBQztZQUM3QixJQUFJLEVBQUUsTUFBTSxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDO1lBQzNCLEtBQUssRUFBRSxDQUFDLENBQUMsR0FBRyxDQUFDLEtBQUs7WUFDbEIsUUFBUSxFQUFFLEdBQUcsQ0FBQyxRQUFRLElBQUksRUFBRTtZQUM1QixpQkFBaUI7WUFDakIsU0FBUyxFQUFFLGVBQWUsQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLFNBQVMsSUFBSSxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUU7WUFDckQsV0FBVyxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLFNBQVMsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUU7WUFDakQsVUFBVSxFQUFFLEdBQUcsQ0FBQyxVQUFVLElBQUksRUFBRTtZQUNoQyxLQUFLLEVBQUUsR0FBRyxDQUFDLE1BQU0sS0FBSyxRQUFRLElBQUksQ0FBQyxDQUFDLEdBQUcsQ0FBQyxTQUFTO1lBQ2pELFNBQVMsRUFBRSxHQUFHLENBQUMsU0FBUyxJQUFJLEVBQUU7WUFDOUIsVUFBVSxFQUFFLEdBQUcsQ0FBQyxVQUFVO1lBQzFCLFVBQVUsRUFBRSxHQUFHLENBQUMsVUFBVTtTQUMzQixDQUFDO0lBQ0osQ0FBQztDQUNGLENBQUE7QUEvYVksb0RBQW9CO0FBRS9CO0lBREMsSUFBQSwyQkFBaUIsRUFBQyxnQ0FBc0IsQ0FBQzs4QkFDbEIsb0JBQVU7b0VBQXlCO0FBRzNEO0lBREMsSUFBQSwyQkFBaUIsRUFBQyx1QkFBZ0IsQ0FBQzs4QkFDbEIsb0JBQVU7OERBQW1CO0FBRy9DO0lBREMsSUFBQSxhQUFNLEVBQUMsU0FBUyxDQUFDOzsyREFDSjsrQkFSSCxvQkFBb0I7SUFEaEMsSUFBQSxjQUFPLEdBQUU7R0FDRyxvQkFBb0IsQ0ErYWhDIn0=