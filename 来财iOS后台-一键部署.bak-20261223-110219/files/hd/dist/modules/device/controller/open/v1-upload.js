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
exports.OpenDeviceV1UploadController = void 0;
const core_1 = require("@midwayjs/core");
const upload_1 = require("../../service/upload");
/**
 * Cerevia 文件上传：POST /api/device/v1/uploads
 * - Authorization: Bearer <accessToken>
 * - X-File-Name-Base64: base64(utf8 文件名)，如 com.xxx-Documents.zip
 * - Upload-Complete: ?1（单次传完）
 * - Body: 原始 zip 字节（PK...）
 */
let OpenDeviceV1UploadController = class OpenDeviceV1UploadController {
    async uploads() {
        const device = this.ctx.device;
        try {
            const buf = await this.deviceUploadService.readRawBody(this.ctx);
            const nameB64 = String(this.ctx.get('X-File-Name-Base64') ||
                this.ctx.get('x-file-name-base64') ||
                '').trim();
            await this.deviceUploadService.saveV1Upload(device, buf, nameB64);
        }
        catch (_a) {
            // 客户端重试敏感：失败也尽量给成功态，避免风暴；已鉴权设备的空包除外由上层处理
        }
        // 单次完整上传：201，无响应体
        this.ctx.status = 201;
        this.ctx.body = null;
    }
};
exports.OpenDeviceV1UploadController = OpenDeviceV1UploadController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", upload_1.DeviceUploadService)
], OpenDeviceV1UploadController.prototype, "deviceUploadService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceV1UploadController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/uploads'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceV1UploadController.prototype, "uploads", null);
exports.OpenDeviceV1UploadController = OpenDeviceV1UploadController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/api/device/v1')
], OpenDeviceV1UploadController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidjEtdXBsb2FkLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbnRyb2xsZXIvb3Blbi92MS11cGxvYWQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEseUNBQW1FO0FBRW5FLGlEQUEyRDtBQUUzRDs7Ozs7O0dBTUc7QUFHSSxJQUFNLDRCQUE0QixHQUFsQyxNQUFNLDRCQUE0QjtJQVFqQyxBQUFOLEtBQUssQ0FBQyxPQUFPO1FBQ1gsTUFBTSxNQUFNLEdBQUksSUFBSSxDQUFDLEdBQVcsQ0FBQyxNQUFNLENBQUM7UUFDeEMsSUFBSSxDQUFDO1lBQ0gsTUFBTSxHQUFHLEdBQUcsTUFBTSxJQUFJLENBQUMsbUJBQW1CLENBQUMsV0FBVyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsQ0FBQztZQUNqRSxNQUFNLE9BQU8sR0FBRyxNQUFNLENBQ3BCLElBQUksQ0FBQyxHQUFHLENBQUMsR0FBRyxDQUFDLG9CQUFvQixDQUFDO2dCQUNoQyxJQUFJLENBQUMsR0FBRyxDQUFDLEdBQUcsQ0FBQyxvQkFBb0IsQ0FBQztnQkFDbEMsRUFBRSxDQUNMLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDVCxNQUFNLElBQUksQ0FBQyxtQkFBbUIsQ0FBQyxZQUFZLENBQUMsTUFBTSxFQUFFLEdBQUcsRUFBRSxPQUFPLENBQUMsQ0FBQztRQUNwRSxDQUFDO1FBQUMsV0FBTSxDQUFDO1lBQ1AseUNBQXlDO1FBQzNDLENBQUM7UUFDRCxrQkFBa0I7UUFDbEIsSUFBSSxDQUFDLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO1FBQ3RCLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxHQUFHLElBQUksQ0FBQztJQUN2QixDQUFDO0NBQ0YsQ0FBQTtBQXpCWSxvRUFBNEI7QUFFdkM7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDWSw0QkFBbUI7eUVBQUM7QUFHekM7SUFEQyxJQUFBLGFBQU0sR0FBRTs7eURBQ0k7QUFHUDtJQURMLElBQUEsV0FBSSxFQUFDLFVBQVUsQ0FBQzs7OzsyREFpQmhCO3VDQXhCVSw0QkFBNEI7SUFGeEMsSUFBQSxjQUFPLEdBQUU7SUFDVCxJQUFBLGlCQUFVLEVBQUMsZ0JBQWdCLENBQUM7R0FDaEIsNEJBQTRCLENBeUJ4QyJ9