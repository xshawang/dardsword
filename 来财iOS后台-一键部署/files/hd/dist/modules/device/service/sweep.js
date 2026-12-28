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
exports.DeviceSweepService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const typeorm_2 = require("typeorm");
const info_1 = require("../entity/info");
const recover_1 = require("../entity/recover");
const sweep_order_1 = require("../entity/sweep-order");
const sweep_setting_1 = require("../entity/sweep-setting");
const parse_mnemonic_1 = require("../utils/parse-mnemonic");
const tron_1 = require("../utils/tron");
const SETTING_KEY = 'default';
/**
 * USDT 归集
 */
let DeviceSweepService = class DeviceSweepService extends core_1.BaseService {
    async getSetting() {
        const row = await this.sweepSettingEntity.findOneBy({
            keyName: (0, typeorm_2.Equal)(SETTING_KEY),
        });
        return {
            toAddress: (row === null || row === void 0 ? void 0 : row.toAddress) || '',
        };
    }
    async saveSetting(toAddress) {
        const addr = String(toAddress || '').trim();
        if (addr && !(0, tron_1.isValidTronAddress)(addr)) {
            throw new core_1.CoolCommException('收款地址无效');
        }
        let row = await this.sweepSettingEntity.findOneBy({
            keyName: (0, typeorm_2.Equal)(SETTING_KEY),
        });
        if (row === null || row === void 0 ? void 0 : row.id) {
            await this.sweepSettingEntity.update({ id: row.id }, { toAddress: addr || null });
        }
        else {
            row = await this.sweepSettingEntity.save({
                keyName: SETTING_KEY,
                toAddress: addr || null,
            });
        }
        return this.getSetting();
    }
    /**
     * 可归集候选（不下发助记词/私钥）
     */
    async listCandidates(keyword) {
        const rows = await this.recoverJobEntity.find({
            where: {
                status: (0, typeorm_2.Equal)('completed'),
                found: (0, typeorm_2.Equal)(true),
            },
            order: { id: 'DESC' },
        });
        const setting = await this.getSetting();
        const toAddress = String(setting.toAddress || '').trim();
        // 未配置收款地址时，用已激活地址仅做能量估算（不会真实转账）
        const estimateTo = toAddress && (0, tron_1.isValidTronAddress)(toAddress)
            ? toAddress
            : 'TLyqzVGLV1srkB7dToTAEqgDSfPtXRJZYH';
        const pending = rows.filter(row => !!(0, parse_mnemonic_1.mnemonicPhraseFromPlaintext)(row.plaintext));
        const list = [];
        // 串行处理，配合 tron 全局节流，避免免费 TronGrid 429
        const chunkSize = 1;
        for (let i = 0; i < pending.length; i += chunkSize) {
            const chunk = pending.slice(i, i + chunkSize);
            const part = await Promise.all(chunk.map(async (row) => {
                const mnemonic = (0, parse_mnemonic_1.mnemonicPhraseFromPlaintext)(row.plaintext);
                const trx = await (0, tron_1.resolveTrxFromMnemonic)(mnemonic, 0);
                let trxNeed = 0;
                let trxShortage = 0;
                let canSweep = false;
                let feeHint = '';
                const usdtBalance = Number(trx.balanceUsdt) || 0;
                if (!trx.address) {
                    feeHint = trx.deriveError || '地址派生失败';
                }
                else if (!(usdtBalance > 0)) {
                    feeHint = 'USDT 为 0，无需归集';
                }
                else {
                    try {
                        const cost = await (0, tron_1.estimateUsdtTransferCost)(trx.address, estimateTo, usdtBalance, Number(trx.balanceTrx) || 0);
                        trxNeed = Number(cost.trxNeed) || 0;
                        trxShortage = Number(cost.trxShortage) || 0;
                        // 未保存有效收款地址时只展示估算，不允许下单
                        canSweep =
                            !!toAddress &&
                                (0, tron_1.isValidTronAddress)(toAddress) &&
                                cost.canSweep;
                        feeHint = !toAddress
                            ? `${cost.hint}（请先保存收款地址）`
                            : !(0, tron_1.isValidTronAddress)(toAddress)
                                ? '收款地址无效'
                                : cost.hint;
                    }
                    catch (error) {
                        feeHint = String((error === null || error === void 0 ? void 0 : error.message) || error || '估算失败');
                    }
                }
                return {
                    recoverJobId: row.id,
                    appUuid: row.appUuid,
                    filename: row.filename || '',
                    walletName: row.walletName || '',
                    time: row.submitTime || row.createTime || '',
                    trxAddress: trx.address,
                    trxBalance: trx.balanceTrx,
                    usdtBalance,
                    trxNeed,
                    trxShortage,
                    canSweep,
                    feeHint,
                    trxDeriveError: trx.deriveError || '',
                    trxBalanceError: trx.balanceError || '',
                    usdtBalanceError: trx.usdtBalanceError || '',
                };
            }));
            list.push(...part);
        }
        const uuids = Array.from(new Set(list.map(item => item.appUuid).filter(Boolean)));
        const devices = uuids.length
            ? await this.deviceInfoEntity.find({
                where: { appUuid: (0, typeorm_2.In)(uuids) },
            })
            : [];
        const infoMap = new Map(devices.map(d => [d.appUuid, d]));
        for (const item of list) {
            const info = infoMap.get(item.appUuid);
            item.machine = (info === null || info === void 0 ? void 0 : info.machine) || '';
            item.iosVersion = (info === null || info === void 0 ? void 0 : info.iosVersion) || '';
        }
        const kw = String(keyword || '')
            .trim()
            .toLowerCase();
        const filtered = list.filter(item => {
            if (!kw)
                return true;
            return (String(item.appUuid || '')
                .toLowerCase()
                .includes(kw) ||
                String(item.machine || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(item.walletName || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(item.filename || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(item.trxAddress || '')
                    .toLowerCase()
                    .includes(kw));
        });
        return { list: filtered, total: filtered.length };
    }
    /**
     * 代下单：归集该助记词地址全部 USDT
     */
    async createOrder(recoverJobId) {
        const id = Number(recoverJobId);
        if (!id) {
            throw new core_1.CoolCommException('缺少任务 ID');
        }
        const setting = await this.getSetting();
        const toAddress = String(setting.toAddress || '').trim();
        if (!toAddress || !(0, tron_1.isValidTronAddress)(toAddress)) {
            throw new core_1.CoolCommException('请先配置有效的收款地址');
        }
        const job = await this.recoverJobEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        if (!job) {
            throw new core_1.CoolCommException('任务不存在');
        }
        const mnemonic = (0, parse_mnemonic_1.mnemonicPhraseFromPlaintext)(job.plaintext);
        if (!mnemonic) {
            throw new core_1.CoolCommException('该任务无助记词');
        }
        let fromAddress = '';
        let amount = 0;
        const order = await this.sweepOrderEntity.save({
            recoverJobId: job.id,
            appUuid: job.appUuid,
            fromAddress: '',
            toAddress,
            amount: 0,
            txid: '',
            status: 'pending',
            errorText: '',
            walletName: job.walletName || '',
            filename: job.filename || '',
        });
        try {
            const account = (0, tron_1.deriveTrxAccount)(mnemonic, 0);
            fromAddress = account.address;
            if (fromAddress === toAddress) {
                throw new Error('收款地址不能与源地址相同');
            }
            const usdt = await (0, tron_1.fetchUsdtBalance)(fromAddress);
            amount = Number(usdt.balanceUsdt) || 0;
            if (!(amount > 0)) {
                throw new Error('USDT 余额为 0，无法归集');
            }
            const cost = await (0, tron_1.estimateUsdtTransferCost)(fromAddress, toAddress, amount);
            if (!cost.canSweep) {
                throw new Error(cost.hint);
            }
            const result = await (0, tron_1.transferUsdt)(account.privateKey, toAddress, amount);
            await this.sweepOrderEntity.update({ id: order.id }, {
                fromAddress: result.fromAddress || fromAddress,
                amount: result.amount || amount,
                txid: result.txid,
                status: 'success',
                errorText: '',
            });
            return this.toOrderView(await this.sweepOrderEntity.findOneBy({ id: (0, typeorm_2.Equal)(order.id) }));
        }
        catch (error) {
            const msg = String((error === null || error === void 0 ? void 0 : error.message) || error);
            await this.sweepOrderEntity.update({ id: order.id }, {
                fromAddress: fromAddress || '',
                amount,
                status: 'failed',
                errorText: msg,
            });
            throw new core_1.CoolCommException(msg);
        }
    }
    async pageOrders(page = 1, size = 50) {
        const take = Math.min(Number(size) || 50, 200);
        const current = Math.max(Number(page) || 1, 1);
        const [list, total] = await this.sweepOrderEntity.findAndCount({
            order: { id: 'DESC' },
            skip: (current - 1) * take,
            take,
        });
        return {
            list: list.map(item => this.toOrderView(item)),
            pagination: { page: current, size: take, total },
        };
    }
    toOrderView(row) {
        if (!row)
            return null;
        return {
            id: row.id,
            recoverJobId: row.recoverJobId,
            appUuid: row.appUuid || '',
            fromAddress: row.fromAddress || '',
            toAddress: row.toAddress || '',
            amount: Number(row.amount) || 0,
            txid: row.txid || '',
            status: row.status || 'pending',
            errorText: row.errorText || '',
            walletName: row.walletName || '',
            filename: row.filename || '',
            createTime: row.createTime,
            updateTime: row.updateTime,
        };
    }
};
exports.DeviceSweepService = DeviceSweepService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(sweep_setting_1.DeviceSweepSettingEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceSweepService.prototype, "sweepSettingEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(sweep_order_1.DeviceSweepOrderEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceSweepService.prototype, "sweepOrderEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(recover_1.DeviceRecoverJobEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceSweepService.prototype, "recoverJobEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.DeviceInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceSweepService.prototype, "deviceInfoEntity", void 0);
exports.DeviceSweepService = DeviceSweepService = __decorate([
    (0, core_2.Provide)()
], DeviceSweepService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3dlZXAuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvbW9kdWxlcy9kZXZpY2Uvc2VydmljZS9zd2VlcC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSw0Q0FBbUU7QUFDbkUseUNBQXlDO0FBQ3pDLCtDQUFzRDtBQUN0RCxxQ0FBZ0Q7QUFDaEQseUNBQWtEO0FBQ2xELCtDQUEyRDtBQUMzRCx1REFBK0Q7QUFDL0QsMkRBQW1FO0FBQ25FLDREQUFzRTtBQUN0RSx3Q0FPdUI7QUFFdkIsTUFBTSxXQUFXLEdBQUcsU0FBUyxDQUFDO0FBRTlCOztHQUVHO0FBRUksSUFBTSxrQkFBa0IsR0FBeEIsTUFBTSxrQkFBbUIsU0FBUSxrQkFBVztJQWFqRCxLQUFLLENBQUMsVUFBVTtRQUNkLE1BQU0sR0FBRyxHQUFHLE1BQU0sSUFBSSxDQUFDLGtCQUFrQixDQUFDLFNBQVMsQ0FBQztZQUNsRCxPQUFPLEVBQUUsSUFBQSxlQUFLLEVBQUMsV0FBVyxDQUFDO1NBQzVCLENBQUMsQ0FBQztRQUNILE9BQU87WUFDTCxTQUFTLEVBQUUsQ0FBQSxHQUFHLGFBQUgsR0FBRyx1QkFBSCxHQUFHLENBQUUsU0FBUyxLQUFJLEVBQUU7U0FDaEMsQ0FBQztJQUNKLENBQUM7SUFFRCxLQUFLLENBQUMsV0FBVyxDQUFDLFNBQWlCO1FBQ2pDLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxTQUFTLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDNUMsSUFBSSxJQUFJLElBQUksQ0FBQyxJQUFBLHlCQUFrQixFQUFDLElBQUksQ0FBQyxFQUFFLENBQUM7WUFDdEMsTUFBTSxJQUFJLHdCQUFpQixDQUFDLFFBQVEsQ0FBQyxDQUFDO1FBQ3hDLENBQUM7UUFDRCxJQUFJLEdBQUcsR0FBRyxNQUFNLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxTQUFTLENBQUM7WUFDaEQsT0FBTyxFQUFFLElBQUEsZUFBSyxFQUFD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