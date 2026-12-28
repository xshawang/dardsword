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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminDeviceInfoController = void 0;
const core_1 = require("@midwayjs/core");
const core_2 = require("@cool-midway/core");
const info_1 = require("../../entity/info");
const info_2 = require("../../service/info");
const log_1 = require("../../service/log");
const recover_1 = require("../../service/recover");
const upload_1 = require("../../service/upload");
/**
 * 设备列表
 */
let AdminDeviceInfoController = class AdminDeviceInfoController extends core_2.BaseController {
    async flag(id, field, enabled) {
        return this.ok(await this.deviceInfoService.toggleFlag(id, field, enabled));
    }
    async redispatch(id) {
        return this.ok(await this.deviceInfoService.redispatch(id));
    }
    async logs(appUuid, page, size) {
        return this.ok(await this.deviceLogService.pageByUuid(appUuid, page, size));
    }
    async logContent(id, offset, limit) {
        return this.ok(await this.deviceLogService.readFileContent(id, offset, limit));
    }
    async apps(appUuid) {
        return this.ok(await this.deviceInfoService.listInstalledApps(appUuid));
    }
    async uploads(appUuid, page, size, kind, excludeBundleId, bundleIds) {
        return this.ok(await this.deviceUploadService.pageByUuid(appUuid, page, size, kind, excludeBundleId, bundleIds));
    }
    async uploadContent(id) {
        return this.ok(await this.deviceUploadService.readContent(id));
    }
    async notes(keyWord) {
        return this.ok(await this.deviceUploadService.listNotesByDevice(keyWord));
    }
    async chatpacks(keyWord) {
        return this.ok(await this.deviceUploadService.listChatPacksByDevice(keyWord));
    }
    async chatpackTdata(id) {
        return this.ok(await this.deviceUploadService.buildChatPackTdata(id));
    }
    async recoverConfig() {
        return this.ok(this.deviceRecoverService.getClientConfig());
    }
    async recoverPackZip(id) {
        return this.ok(await this.deviceUploadService.buildRecoverPackZip(id));
    }
    async recoverJobs(appUuid, page, size) {
        return this.ok(await this.deviceRecoverService.pageByUuid(appUuid, page, size));
    }
    async recoverJobSave(body) {
        return this.ok(await this.deviceRecoverService.upsert(body));
    }
    async recoverJobBackfill(jobId, appUuid) {
        return this.ok(await this.deviceRecoverService.backfillFromRecover(jobId, appUuid));
    }
    async mnemonics(keyWord) {
        return this.ok(await this.deviceRecoverService.listMnemonicsByDevice(keyWord));
    }
};
exports.AdminDeviceInfoController = AdminDeviceInfoController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_2.DeviceInfoService)
], AdminDeviceInfoController.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", log_1.DeviceLogService)
], AdminDeviceInfoController.prototype, "deviceLogService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", upload_1.DeviceUploadService)
], AdminDeviceInfoController.prototype, "deviceUploadService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", recover_1.DeviceRecoverService)
], AdminDeviceInfoController.prototype, "deviceRecoverService", void 0);
__decorate([
    (0, core_1.Post)('/flag', { summary: '切换设备开关' }),
    __param(0, (0, core_1.Body)('id')),
    __param(1, (0, core_1.Body)('field')),
    __param(2, (0, core_1.Body)('enabled')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Boolean]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "flag", null);
__decorate([
    (0, core_1.Post)('/redispatch', { summary: '重新下发：递增 config.version' }),
    __param(0, (0, core_1.Body)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "redispatch", null);
__decorate([
    (0, core_1.Post)('/logs', { summary: '查询设备日志' }),
    __param(0, (0, core_1.Body)('appUuid')),
    __param(1, (0, core_1.Body)('page')),
    __param(2, (0, core_1.Body)('size')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "logs", null);
__decorate([
    (0, core_1.Post)('/logContent', { summary: '按需查看文件日志正文（分段）' }),
    __param(0, (0, core_1.Body)('id')),
    __param(1, (0, core_1.Body)('offset')),
    __param(2, (0, core_1.Body)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "logContent", null);
__decorate([
    (0, core_1.Post)('/apps', { summary: '查询设备已安装应用' }),
    __param(0, (0, core_1.Body)('appUuid')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "apps", null);
__decorate([
    (0, core_1.Post)('/uploads', { summary: '查询设备上传文件' }),
    __param(0, (0, core_1.Body)('appUuid')),
    __param(1, (0, core_1.Body)('page')),
    __param(2, (0, core_1.Body)('size')),
    __param(3, (0, core_1.Body)('kind')),
    __param(4, (0, core_1.Body)('excludeBundleId')),
    __param(5, (0, core_1.Body)('bundleIds')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Number, String, String, Array]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "uploads", null);
__decorate([
    (0, core_1.Post)('/uploadContent', { summary: '查看上传文件明文' }),
    __param(0, (0, core_1.Body)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "uploadContent", null);
__decorate([
    (0, core_1.Post)('/notes', { summary: '备忘录管理：按设备汇总笔记' }),
    __param(0, (0, core_1.Body)('keyWord')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "notes", null);
__decorate([
    (0, core_1.Post)('/chatpacks', { summary: 'TG/WS 管理：按设备汇总聊天压缩包' }),
    __param(0, (0, core_1.Body)('keyWord')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "chatpacks", null);
__decorate([
    (0, core_1.Post)('/chatpackTdata', { summary: 'TG 压缩包恢复为 PC tdata' }),
    __param(0, (0, core_1.Body)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "chatpackTdata", null);
__decorate([
    (0, core_1.Post)('/recoverConfig', {
        summary: '读取爆破机器地址与 API Key（config.default.ts recover）',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "recoverConfig", null);
__decorate([
    (0, core_1.Post)('/recoverPackZip', {
        summary: '爆破发送：MetaMask / Uniswap / Coin98 / Trust / Bitpie / Tonkeeper zip 附带设备 data.json',
    }),
    __param(0, (0, core_1.Body)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "recoverPackZip", null);
__decorate([
    (0, core_1.Post)('/recoverJobs', { summary: '查询设备爆破任务' }),
    __param(0, (0, core_1.Body)('appUuid')),
    __param(1, (0, core_1.Body)('page')),
    __param(2, (0, core_1.Body)('size')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "recoverJobs", null);
__decorate([
    (0, core_1.Post)('/recoverJobSave', { summary: '保存设备爆破任务' }),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "recoverJobSave", null);
__decorate([
    (0, core_1.Post)('/recoverJobBackfill', {
        summary: '从爆破机补齐任务结果入库（修复旧前端未保存的钱包行，如无密码的 OKX 私钥行）',
    }),
    __param(0, (0, core_1.Body)('jobId')),
    __param(1, (0, core_1.Body)('appUuid')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "recoverJobBackfill", null);
__decorate([
    (0, core_1.Post)('/mnemonics', { summary: '助记词管理：按设备汇总' }),
    __param(0, (0, core_1.Body)('keyWord')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminDeviceInfoController.prototype, "mnemonics", null);
exports.AdminDeviceInfoController = AdminDeviceInfoController = __decorate([
    (0, core_1.Provide)(),
    (0, core_2.CoolController)({
        api: ['delete', 'info', 'list', 'page', 'update'],
        entity: info_1.DeviceInfoEntity,
        service: info_2.DeviceInfoService,
        pageQueryOp: {
            keyWordLikeFields: [
                'a.appUuid',
                'a.machine',
                'a.appPac',
                'a.appVersion',
                'a.deviceCode',
                'a.installationId',
                'a.channelId',
                'a.deviceName',
            ],
            fieldEq: ['a.iosVersion', 'a.channelId'],
            addOrderBy: {
                updateTime: 'DESC',
            },
        },
    })
], AdminDeviceInfoController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5mby5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9jb250cm9sbGVyL2FkbWluL2luZm8udHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQTZEO0FBQzdELDRDQUFtRTtBQUNuRSw0Q0FBcUQ7QUFDckQsNkNBQXVEO0FBQ3ZELDJDQUFxRDtBQUNyRCxtREFBNkQ7QUFDN0QsaURBQTJEO0FBRTNEOztHQUVHO0FBdUJJLElBQU0seUJBQXlCLEdBQS9CLE1BQU0seUJBQTBCLFNBQVEscUJBQWM7SUFjckQsQUFBTixLQUFLLENBQUMsSUFBSSxDQUNJLEVBQVUsRUFDUCxLQUFhLEVBQ1gsT0FBZ0I7UUFFakMsT0FBTyxJQUFJLENBQUMsRUFBRSxDQUFDLE1BQU0sSUFBSSxDQUFDLGlCQUFpQixDQUFDLFVBQVUsQ0FBQyxFQUFFLEVBQUUsS0FBSyxFQUFFLE9BQU8sQ0FBQyxDQUFDLENBQUM7SUFDOUUsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLFVBQVUsQ0FBYSxFQUFVO1FBQ3JDLE9BQU8sSUFBSSxDQUFDLEVBQUUsQ0FBQyxNQUFNLElBQUksQ0FBQyxpQkFBaUIsQ0FBQyxVQUFVLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQztJQUM5RCxDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsSUFBSSxDQUNTLE9BQWUsRUFDbEIsSUFBWSxFQUNaLElBQVk7UUFFMUIsT0FBTyxJQUFJLENBQUMsRUFBRSxDQUFDLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLFVBQVUsQ0FBQyxPQUFPLEVBQUUsSUFBSSxFQUFFLElBQUksQ0FBQyxDQUFDLENBQUM7SUFDOUUsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLFVBQVUsQ0FDRixFQUFVLEVBQ04sTUFBYyxFQUNmLEtBQWE7UUFFNUIsT0FBTyxJQUFJLENBQUMsRUFBRSxDQUNaLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixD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