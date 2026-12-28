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
exports.DeviceLogService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const fs = require("fs");
const path = require("path");
const typeorm_2 = require("typeorm");
const path_1 = require("../../../comm/path");
const info_1 = require("../entity/info");
const log_1 = require("../entity/log");
const info_2 = require("./info");
const LIST_TEXT_MAX = 500;
const VIEW_TEXT_MAX = 512 * 1024;
const UUID_RE = /[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;
/**
 * 设备日志
 *
 * 注意：POST /report（ES）用 udid 做设备主键；
 * POST /?mode=raw 的 name/正文用 idfv。二者不同，需关联后才能在设备列表里看到。
 */
let DeviceLogService = class DeviceLogService extends core_1.BaseService {
    /**
     * 解密并保存客户端短日志（进库 text，现有弹窗直接展示）
     */
    async report(params, appUuidHeader) {
        const data = this.deviceInfoService.decryptParams(params);
        const appUuid = data.app_uuid || appUuidHeader;
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const text = data.text != null
            ? String(data.text)
            : typeof data.log === 'string'
                ? data.log
                : JSON.stringify(data);
        await this.deviceLogEntity.save({
            appUuid,
            text,
            reportTime: data.timestamp,
            payload: data,
        });
        return appUuid;
    }
    /**
     * 读取 POST 原始字节（octet-stream）
     */
    async readRawBody(ctx) {
        const body = ctx.request.body;
        if (Buffer.isBuffer(body)) {
            return body;
        }
        if (typeof body === 'string' && body.length) {
            return Buffer.from(body);
        }
        if (body && Buffer.isBuffer(body.data)) {
            return body.data;
        }
        // 部分环境下 bodyparser 已把 octet-stream 收成 Uint8Array
        if (body && ArrayBuffer.isView(body)) {
            const view = body;
            return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
        }
        const req = ctx.req;
        if (req.readableEnded || req.complete) {
            return Buffer.alloc(0);
        }
        return new Promise((resolve, reject) => {
            const chunks = [];
            let size = 0;
            const max = 100 * 1024 * 1024;
            const onData = (chunk) => {
                size += chunk.length;
                if (size > max) {
                    req.off('data', onData);
                    req.off('end', onEnd);
                    req.off('error', onErr);
                    reject(new core_1.CoolCommException('日志过大'));
                    return;
                }
                chunks.push(chunk);
            };
            const onEnd = () => resolve(Buffer.concat(chunks));
            const onErr = (err) => reject(err);
            req.on('data', onData);
            req.on('end', onEnd);
            req.on('error', onErr);
        });
    }
    extractUuid(value) {
        const m = String(value || '').match(/[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/);
        return m ? m[0] : '';
    }
    collectUuids(...values) {
        const set = new Set();
        for (const value of values) {
            if (value == null)
                continue;
            const text = typeof value === 'string' ? value : JSON.stringify(value);
            const matches = text.match(UUID_RE) || [];
            for (const id of matches) {
                set.add(id);
            }
        }
        return [...set];
    }
    parseRawBodyMeta(bodyText) {
        const pick = (key) => {
            var _a;
            const m = bodyText.match(new RegExp(`^${key}:\\s*(.+)$`, 'im'));
            return ((_a = m === null || m === void 0 ? void 0 : m[1]) === null || _a === void 0 ? void 0 : _a.trim()) || '';
        };
        return {
            idfv: this.extractUuid(pick('idfv')) || this.extractUuid(bodyText),
            ios: pick('ios') || pick('osv'),
            device: pick('device'),
            label: pick('label'),
        };
    }
    /**
     * 解析 /?mode=raw&name= 的设备目录与文件名
     * - logs/lara_log_*.txt
     * - cold_wallets.zip
     */
    parseRawUploadName(name, bodyText) {
        var _a;
        const decoded = decodeURIComponent(String(name || '').replace(/\\/g, '/'));
        const normalized = path.posix
            .normalize(decoded)
            .replace(/^(\.\.(\/|$))+/, '');
        if (!normalized ||
            normalized.includes('..') ||
            normalized.startsWith('/')) {
            throw new core_1.CoolCommException('非法 name');
        }
        const parts = normalized.split('/').filter(Boolean);
        if (parts.length < 2) {
            throw new core_1.CoolCommException('name 格式错误');
        }
        const deviceLabel = parts[0];
        const bodyMeta = this.parseRawBodyMeta(bodyText || '');
        const iosFromLabel = ((_a = deviceLabel.match(/iOS\s*([\d.]+)/i)) === null || _a === void 0 ? void 0 : _a[1]) || bodyMeta.ios || '';
        // name 里的 UUID 多为 idfv，与 /report 的 udid 不同
        const idfv = this.extractUuid(deviceLabel) ||
            bodyMeta.idfv ||
            this.extractUuid(bodyText || '');
        if (!idfv) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const filename = path.basename(parts[parts.length - 1]);
        const isColdWallet = /^cold_wallets\.zip$/i.test(filename);
        const isLaraLog = /^lara_log_.+\.txt$/i.test(filename);
        if (!isColdWallet && !isLaraLog) {
            throw new core_1.CoolCommException('不支持的 raw 文件类型');
        }
        let stamp = '';
        let shortName = '';
        let step = '';
        if (isLaraLog) {
            const m = filename.match(/^lara_log_(\d{8}_\d{6})_(.+)\.txt$/i);
            if (m) {
                stamp = m[1];
                const rest = m[2];
                const idx = rest.indexOf('_');
                if (idx > 0) {
                    shortName = rest.slice(0, idx);
                    step = rest.slice(idx + 1);
                }
                else {
                    shortName = rest;
                }
            }
        }
        return {
            kind: (isColdWallet ? 'cold_wallet' : 'lara_log'),
            idfv,
            deviceLabel,
            remoteName: normalized,
            filename,
            stamp,
            shortName,
            step,
            ios: iosFromLabel,
            deviceName: bodyMeta.device,
            label: bodyMeta.label,
        };
    }
    /**
     * 解析 name 并关联到设备列表主键（供 raw 日志 / cold_wallets.zip 共用）
     */
    async bindRawUploadOwner(name, bodyText = '') {
        const meta = this.parseRawUploadName(name, bodyText);
        const ownerUuid = await this.resolveOwnerUuid(meta.idfv, meta.ios);
        await this.touchDeviceIdfv(ownerUuid, meta.idfv, meta);
        return { ...meta, ownerUuid };
    }
    /**
     * 把 idfv 关联到设备列表里的主键（通常是 /report 的 udid）
     */
    async resolveOwnerUuid(idfv, ios) {
        // 1) 已有以 idfv 为主键的设备
        const byIdfv = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(idfv),
        });
        if (byIdfv) {
            return byIdfv.appUuid;
        }
        // 2) payload 里已记录过该 idfv（之前关联过）
        const linked = await this.deviceInfoEntity
            .createQueryBuilder('d')
            .where('d.payload LIKE :idfv', { idfv: `%${idfv}%` })
            .orderBy('d.updateTime', 'DESC')
            .getOne();
        if (linked === null || linked === void 0 ? void 0 : linked.appUuid) {
            return linked.appUuid;
        }
        // 3) 软关联：近期 ES /report 设备，同系统版本时优先挂到最新一台
        const since = new Date(Date.now() - 72 * 3600 * 1000);
        let qb = this.deviceInfoEntity
            .createQueryBuilder('d')
            .where('d.updateTime > :since', { since })
            .orderBy('d.updateTime', 'DESC')
            .take(20);
        if (ios) {
            qb = qb.andWhere('(d.iosVersion = :ios OR d.payload LIKE :iosLike)', {
                ios,
                iosLike: `%"osv":"${ios}"%`,
            });
        }
        const recent = await qb.getMany();
        const esDevices = recent.filter(d => { var _a, _b; return ((_a = d.payload) === null || _a === void 0 ? void 0 : _a.protocol) === 'es-report' || ((_b = d.payload) === null || _b === void 0 ? void 0 : _b.udid); });
        const pool = esDevices.length ? esDevices : recent;
        if (pool.length === 1) {
            return pool[0].appUuid;
        }
        if (pool.length > 1 && ios) {
            // 多台时仍取最近更新的一台（同 ios），避免日志漂到旧设备
            return pool[0].appUuid;
        }
        // 4) 回退：以 idfv 作为设备主键（至少能单独出现在列表）
        return idfv;
    }
    async touchDeviceIdfv(ownerUuid, idfv, meta) {
        var _a;
        const device = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(ownerUuid),
        });
        if (device) {
            const payload = {
                ...(device.payload || {}),
                idfv,
                protocol: ((_a = device.payload) === null || _a === void 0 ? void 0 : _a.protocol) || 'es-report',
            };
            await this.deviceInfoEntity.update({ id: device.id }, {
                payload,
                iosVersion: device.iosVersion || meta.ios || undefined,
                machine: device.machine || meta.deviceName || undefined,
                reportTime: Date.now(),
            });
            return;
        }
        // 列表里还没有对应 /report 设备时，用 idfv 建一条，便于直接点开日志
        await this.deviceInfoEntity.save({
            appUuid: ownerUuid,
            machine: meta.deviceName || undefined,
            iosVersion: meta.ios || undefined,
            reportTime: Date.now(),
            payload: {
                idfv,
                protocol: 'raw-log',
            },
        });
    }
    /**
     * 长日志：全文落盘，库内只存摘要；挂到 /report 对应设备上以便列表可见
     */
    async reportRaw(name, buf) {
        const data = Buffer.isBuffer(buf) ? buf : Buffer.from([]);
        const bodyText = data.toString('utf8');
        const meta = await this.bindRawUploadOwner(name, bodyText);
        if (meta.kind !== 'lara_log') {
            throw new core_1.CoolCommException('非日志文件');
        }
        const ownerUuid = meta.ownerUuid;
        const uploadRoot = (0, path_1.pUploadPath)();
        const relDir = path.join('device', ownerUuid, 'logs');
        const absDir = path.join(uploadRoot, relDir);
        fs.mkdirSync(absDir, { recursive: true });
        const safeFile = filenameSafe(meta.filename);
        const relPath = path.join(relDir, safeFile).replace(/\\/g, '/');
        const absPath = path.join(uploadRoot, relPath);
        if (!absPath.startsWith(path.join(uploadRoot, 'device'))) {
            throw new core_1.CoolCommException('非法路径');
        }
        fs.writeFileSync(absPath, data);
        const summary = `[文件日志] ${meta.filename} (${data.length} bytes)`;
        await this.deviceLogEntity.save({
            appUuid: ownerUuid,
            text: summary,
            reportTime: Date.now(),
            payload: {
                protocol: 'raw',
                remoteName: meta.remoteName,
                deviceLabel: meta.deviceLabel,
                filename: meta.filename,
                filePath: relPath,
                fileSize: data.length,
                stamp: meta.stamp,
                shortName: meta.shortName,
                step: meta.step,
                idfv: meta.idfv,
                ios: meta.ios,
                ownerUuid,
            },
        });
        return ownerUuid;
    }
    /**
     * 收集某设备在日志查询时应对齐的全部标识（udid / installId / idfv）
     */
    async relatedUuids(appUuid) {
        var _a;
        const root = this.extractUuid(appUuid) || String(appUuid).trim();
        const ids = new Set(root ? [root] : []);
        const device = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(root),
        });
        if (device) {
            for (const id of this.collectUuids(device.appUuid, device.payload)) {
                ids.add(id);
            }
        }
        // 兼容：历史上 raw 日志只按 idfv 入库，这里把「payload 含本设备 uuid」的 idfv 也拉进来
        if (root) {
            const linkedLogs = await this.deviceLogEntity
                .createQueryBuilder('l')
                .select(['l.appUuid', 'l.payload'])
                .where('l.payload LIKE :root', { root: `%${root}%` })
                .orderBy('l.id', 'DESC')
                .take(50)
                .getMany();
            for (const row of linkedLogs) {
                for (const id of this.collectUuids(row.appUuid, row.payload)) {
                    ids.add(id);
                }
            }
            // 软关联：同 ios 的近期 orphan idfv 日志（尚无写进当前设备）
            if (device === null || device === void 0 ? void 0 : device.iosVersion) {
                const since = Date.now() - 72 * 3600 * 1000;
                const orphans = await this.deviceLogEntity
                    .createQueryBuilder('l')
                    .where('l.reportTime > :since', { since })
                    .andWhere('l.payload LIKE :raw', { raw: '%"protocol":"raw"%' })
                    .andWhere('l.payload LIKE :ios', {
                    ios: `%"ios":"${device.iosVersion}"%`,
                })
                    .orderBy('l.id', 'DESC')
                    .take(100)
                    .getMany();
                const deviceCount = await this.deviceInfoEntity.count({
                    where: { iosVersion: (0, typeorm_2.Equal)(device.iosVersion) },
                });
                if (deviceCount <= 1) {
                    for (const row of orphans) {
                        for (const id of this.collectUuids(row.appUuid, (_a = row.payload) === null || _a === void 0 ? void 0 : _a.idfv)) {
                            ids.add(id);
                        }
                    }
                }
            }
        }
        return [...ids];
    }
    /**
     * 按设备 UUID 分页查询日志（短日志 + 文件日志共存；列表不返回大文件正文）
     */
    async pageByUuid(appUuid, page = 1, size = 50) {
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const take = Math.min(Number(size) || 50, 200);
        const current = Math.max(Number(page) || 1, 1);
        const related = await this.relatedUuids(appUuid);
        if (!related.length) {
            return {
                list: [],
                pagination: { page: current, size: take, total: 0 },
            };
        }
        const qb = this.deviceLogEntity
            .createQueryBuilder('l')
            .where(new typeorm_2.Brackets(qb1 => {
            qb1.where('l.appUuid IN (:...related)', { related });
            for (let i = 0; i < related.length; i++) {
                qb1.orWhere(`l.appUuid LIKE :like${i}`, {
                    [`like${i}`]: `%${related[i]}%`,
                });
                qb1.orWhere(`l.payload LIKE :pl${i}`, {
                    [`pl${i}`]: `%${related[i]}%`,
                });
            }
        }));
        const total = await qb.clone().getCount();
        const rows = await qb
            .orderBy('l.id', 'DESC')
            .skip((current - 1) * take)
            .take(take)
            .getMany();
        const list = rows.map(row => {
            const payload = row.payload || {};
            const isFile = (payload === null || payload === void 0 ? void 0 : payload.protocol) === 'raw' && (payload === null || payload === void 0 ? void 0 : payload.filePath);
            const text = String(row.text || '');
            return {
                id: row.id,
                appUuid: row.appUuid,
                reportTime: row.reportTime,
                createTime: row.createTime,
                text: isFile
                    ? text || `[文件日志] ${payload.filename || ''}`
                    : text.length > LIST_TEXT_MAX
                        ? `${text.slice(0, LIST_TEXT_MAX)}…`
                        : text,
                isFile: !!isFile,
                filename: isFile ? payload.filename : undefined,
                fileSize: isFile ? Number(payload.fileSize) || 0 : undefined,
                step: isFile ? payload.step : undefined,
                shortName: isFile ? payload.shortName : undefined,
                truncated: !isFile && text.length > LIST_TEXT_MAX,
            };
        });
        return {
            list,
            pagination: { page: current, size: take, total },
        };
    }
    /**
     * 按需读取文件日志正文（限制大小，避免一次性塞爆弹窗）
     */
    async readFileContent(id, offset = 0, limit = VIEW_TEXT_MAX) {
        if (!id) {
            throw new core_1.CoolCommException('缺少日志 id');
        }
        const row = await this.deviceLogEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        if (!row) {
            throw new core_1.CoolCommException('日志不存在');
        }
        const payload = row.payload || {};
        if (payload.protocol !== 'raw' || !payload.filePath) {
            const text = String(row.text || '');
            const sliced = text.length > VIEW_TEXT_MAX ? text.slice(0, VIEW_TEXT_MAX) : text;
            return {
                id: row.id,
                filename: '',
                fileSize: Buffer.byteLength(text, 'utf8'),
                offset: 0,
                nextOffset: Buffer.byteLength(sliced, 'utf8'),
                eof: true,
                text: sliced,
            };
        }
        const uploadRoot = (0, path_1.pUploadPath)();
        const abs = path.join(uploadRoot, String(payload.filePath));
        if (!abs.startsWith(path.join(uploadRoot, 'device')) ||
            !fs.existsSync(abs)) {
            throw new core_1.CoolCommException('日志文件不存在');
        }
        const stat = fs.statSync(abs);
        const start = Math.max(Number(offset) || 0, 0);
        const want = Math.min(Math.max(Number(limit) || VIEW_TEXT_MAX, 1), VIEW_TEXT_MAX);
        const fd = fs.openSync(abs, 'r');
        try {
            const len = Math.min(want, Math.max(stat.size - start, 0));
            const buf = Buffer.alloc(len);
            if (len > 0) {
                fs.readSync(fd, buf, 0, len, start);
            }
            const nextOffset = start + len;
            return {
                id: row.id,
                filename: payload.filename || path.basename(abs),
                fileSize: stat.size,
                offset: start,
                nextOffset,
                eof: nextOffset >= stat.size,
                text: buf.toString('utf8'),
            };
        }
        finally {
            fs.closeSync(fd);
        }
    }
};
exports.DeviceLogService = DeviceLogService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(log_1.DeviceLogEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceLogService.prototype, "deviceLogEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.DeviceInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceLogService.prototype, "deviceInfoEntity", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", info_2.DeviceInfoService)
], DeviceLogService.prototype, "deviceInfoService", void 0);
exports.DeviceLogService = DeviceLogService = __decorate([
    (0, core_2.Provide)()
], DeviceLogService);
function filenameSafe(value) {
    const base = path.basename(String(value || '')).replace(/[^\w.\-]+/g, '_');
    return base || 'lara_log.txt';
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibG9nLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL3NlcnZpY2UvbG9nLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLDRDQUFtRTtBQUNuRSx5Q0FBaUQ7QUFFakQsK0NBQXNEO0FBQ3RELHlCQUF5QjtBQUN6Qiw2QkFBNkI7QUFDN0IscUNBQXNEO0FBQ3RELDZDQUFpRDtBQUNqRCx5Q0FBa0Q7QUFDbEQsdUNBQWdEO0FBQ2hELGlDQUEyQztBQUUzQyxNQUFNLGFBQWEsR0FBRyxHQUFHLENBQUM7QUFDMUIsTUFBTSxhQUFhLEdBQUcsR0FBRyxHQUFHLElBQUksQ0FBQztBQUNqQyxNQUFNLE9BQU8sR0FDWCw4RUFBOEUsQ0FBQztBQUVqRjs7Ozs7R0FLRztBQUVJLElBQU0sZ0JBQWdCLEdBQXRCLE1BQU0sZ0JBQWlCLFNBQVEsa0JBQVc7SUFVL0M7O09BRUc7SUFDSCxLQUFLLENBQUMsTUFBTSxDQUFDLE1BQWMsRUFBRSxhQUFzQjtRQUNqRCxNQUFNLElBQUksR0FBRyxJQUFJLENBQUMsaUJBQWlCLENBQUMsYUFBYSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQzFELE1BQU0sT0FBTyxHQUFHLElBQUksQ0FBQyxRQUFRLElBQUksYUFBYSxDQUFDO1FBQy9DLElBQUksQ0FBQyxPQUFPLEVBQUUsQ0FBQztZQUNiLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUN4QyxDQUFDO1FBQ0QsTUFBTSxJQUFJLEdBQ1IsSUFBSSxDQUFDLElBQUksSUFBSSxJQUFJO1lBQ2YsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDO1lBQ25CLENBQUMsQ0FBQyxPQUFPLElBQUksQ0FBQyxHQUFHLEtBQUssUUFBUTtnQkFDOUIsQ0FBQyxDQUFDLElBQUksQ0FBQyxHQUFHO2dCQUNWLENBQUMsQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLElBQUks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