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
exports.OpenDeviceConfigController = void 0;
const core_1 = require("@midwayjs/core");
const info_1 = require("../../service/info");
/**
 * 设备配置上报，路径固定为 POST /api/device/config
 * 客户端上报：GET/POST /api/device/report
 * report 外层 {code,data,message}，data 为仅含 collect_configs 的 AES-CBC
 * 另有 ES 协议 POST /report（en + Aid，见 es-report.ts），与本接口共存
 */
let OpenDeviceConfigController = class OpenDeviceConfigController {
    async config() {
        const body = (this.ctx.request.body || {});
        const fields = (this.ctx.fields || {});
        const params = fields.params || body.params;
        let appUuid = String(this.ctx.get('X-App-UUID') || '').trim();
        try {
            appUuid =
                (await this.deviceInfoService.report(params, appUuid)) || appUuid;
        }
        catch (_a) {
            // 上报失败不影响响应：客户端只认加密后的配置
        }
        const result = {
            code: 0,
            data: await this.deviceInfoService.encryptReply(appUuid),
            message: 'ok',
        };
        this.ctx.status = 200;
        this.ctx.body = result;
        return result;
    }
    async reportGet() {
        return this.report();
    }
    async reportPost() {
        return this.report();
    }
    async apps() {
        const body = (this.ctx.request.body || {});
        const fields = (this.ctx.fields || {});
        const params = fields.params || body.params;
        const appUuid = String(this.ctx.get('X-App-UUID') || '').trim();
        try {
            if (params) {
                await this.deviceInfoService.reportApps(params, appUuid);
            }
        }
        catch (_a) {
            // 解密失败也不改信封，避免客户端重试死循环
        }
        const result = {
            code: 0,
            data: this.deviceInfoService.encryptPlaintext('{}'),
            message: 'ok',
        };
        this.ctx.status = 200;
        this.ctx.type = 'application/json';
        this.ctx.body = result;
        return result;
    }
    async report() {
        const body = (this.ctx.request.body || {});
        const fields = (this.ctx.fields || {});
        const params = fields.params || body.params;
        let appUuid = String(this.ctx.get('X-App-UUID') || '').trim();
        try {
            if (params) {
                appUuid =
                    (await this.deviceInfoService.report(params, appUuid)) || appUuid;
            }
        }
        catch (_a) {
            // 解密或入库失败也不改响应：客户端只要可解的 data
        }
        const result = {
            code: 0,
            data: await this.deviceInfoService.encryptReportReply(appUuid),
            message: 'ok',
        };
        this.ctx.status = 200;
        this.ctx.type = 'application/json';
        this.ctx.body = result;
        return result;
    }
};
exports.OpenDeviceConfigController = OpenDeviceConfigController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_1.DeviceInfoService)
], OpenDeviceConfigController.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceConfigController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/config'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceConfigController.prototype, "config", null);
__decorate([
    (0, core_1.Get)('/report'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceConfigController.prototype, "reportGet", null);
__decorate([
    (0, core_1.Post)('/report'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceConfigController.prototype, "reportPost", null);
__decorate([
    (0, core_1.Post)('/apps'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceConfigController.prototype, "apps", null);
exports.OpenDeviceConfigController = OpenDeviceConfigController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/api/device')
], OpenDeviceConfigController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlnLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbnRyb2xsZXIvb3Blbi9jb25maWcudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEseUNBQXdFO0FBRXhFLDZDQUF1RDtBQUV2RDs7Ozs7R0FLRztBQUdJLElBQU0sMEJBQTBCLEdBQWhDLE1BQU0sMEJBQTBCO0lBUS9CLEFBQU4sS0FBSyxDQUFDLE1BQU07UUFDVixNQUFNLElBQUksR0FBRyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsT0FBTyxDQUFDLElBQUksSUFBSSxFQUFFLENBQXdCLENBQUM7UUFDbEUsTUFBTSxNQUFNLEdBQUcsQ0FBRSxJQUFJLENBQUMsR0FBVyxDQUFDLE1BQU0sSUFBSSxFQUFFLENBQXdCLENBQUM7UUFDdkUsTUFBTSxNQUFNLEdBQUcsTUFBTSxDQUFDLE1BQU0sSUFBSSxJQUFJLENBQUMsTUFBTSxDQUFDO1FBQzVDLElBQUksT0FBTyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEdBQUcsQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUM5RCxJQUFJLENBQUM7WUFDSCxPQUFPO2dCQUNMLENBQUMsTUFBTSxJQUFJLENBQUMsaUJBQWlCLENBQUMsTUFBTSxDQUFDLE1BQU0sRUFBRSxPQUFPLENBQUMsQ0FBQyxJQUFJLE9BQU8sQ0FBQztRQUN0RSxDQUFDO1FBQUMsV0FBTSxDQUFDO1lBQ1Asd0JBQXdCO1FBQzFCLENBQUM7UUFDRCxNQUFNLE1BQU0sR0FBRztZQUNiLElBQUksRUFBRSxDQUFDO1lBQ1AsSUFBSSxFQUFFLE1BQU0sSUFBSSxDQUFDLGlCQUFpQixDQUFDLFlBQVksQ0FBQyxPQUFPLENBQUM7WUFDeEQsT0FBTyxFQUFFLElBQUk7U0FDZCxDQUFDO1FBQ0YsSUFBSSxDQUFDLEdBQUcsQ0FBQyxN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