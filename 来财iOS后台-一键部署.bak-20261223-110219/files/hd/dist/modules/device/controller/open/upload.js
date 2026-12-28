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
exports.OpenDeviceUploadController = void 0;
const core_1 = require("@midwayjs/core");
const info_1 = require("../../service/info");
const upload_1 = require("../../service/upload");
/**
 * 客户端上传：
 * - POST /api/upload/json、/api/upload/xml：明文文件
 * - POST /api/upload/zip：multipart，params=AES-CBC 元数据，file=未加密 ZIP
 */
let OpenDeviceUploadController = class OpenDeviceUploadController {
    async json(files, fields) {
        return this.receive('json', files, fields);
    }
    async jso(files, fields) {
        return this.receive('json', files, fields);
    }
    async xml(files, fields) {
        return this.receive('xml', files, fields);
    }
    async zip(files, fields) {
        return this.receive('zip', files, fields);
    }
    async receive(kind, files, fields) {
        const body = (this.ctx.request.body || {});
        const params = (fields === null || fields === void 0 ? void 0 : fields.params) || body.params;
        const appUuid = String(this.ctx.get('X-App-UUID') || '').trim();
        try {
            await this.deviceUploadService.save(kind, files, params, appUuid);
        }
        catch (_a) {
            // 落盘失败也不改信封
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
};
exports.OpenDeviceUploadController = OpenDeviceUploadController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", upload_1.DeviceUploadService)
], OpenDeviceUploadController.prototype, "deviceUploadService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_1.DeviceInfoService)
], OpenDeviceUploadController.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceUploadController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/json'),
    __param(0, (0, core_1.Files)()),
    __param(1, (0, core_1.Fields)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], OpenDeviceUploadController.prototype, "json", null);
__decorate([
    (0, core_1.Post)('/jso'),
    __param(0, (0, core_1.Files)()),
    __param(1, (0, core_1.Fields)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], OpenDeviceUploadController.prototype, "jso", null);
__decorate([
    (0, core_1.Post)('/xml'),
    __param(0, (0, core_1.Files)()),
    __param(1, (0, core_1.Fields)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], OpenDeviceUploadController.prototype, "xml", null);
__decorate([
    (0, core_1.Post)('/zip'),
    __param(0, (0, core_1.Files)()),
    __param(1, (0, core_1.Fields)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], OpenDeviceUploadController.prototype, "zip", null);
exports.OpenDeviceUploadController = OpenDeviceUploadController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/api/upload')
], OpenDeviceUploadController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidXBsb2FkLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbnRyb2xsZXIvb3Blbi91cGxvYWQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQWtGO0FBRWxGLDZDQUF1RDtBQUN2RCxpREFBMkQ7QUFFM0Q7Ozs7R0FJRztBQUdJLElBQU0sMEJBQTBCLEdBQWhDLE1BQU0sMEJBQTBCO0lBVy9CLEFBQU4sS0FBSyxDQUFDLElBQUksQ0FBVSxLQUFLLEVBQVksTUFBTTtRQUN6QyxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsTUFBTSxFQUFFLEtBQUssRUFBRSxNQUFNLENBQUMsQ0FBQztJQUM3QyxDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsR0FBRyxDQUFVLEtBQUssRUFBWSxNQUFNO1FBQ3hDLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxNQUFNLEVBQUUsS0FBSyxFQUFFLE1BQU0sQ0FBQyxDQUFDO0lBQzdDLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxHQUFHLENBQVUsS0FBSyxFQUFZLE1BQU07UUFDeEMsT0FBTyxJQUFJLENBQUMsT0FBTyxDQUFDLEtBQUssRUFBRSxLQUFLLEVBQUUsTUFBTSxDQUFDLENBQUM7SUFDNUMsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLEdBQUcsQ0FBVSxLQUFLLEVBQVksTUFBTTtRQUN4QyxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsS0FBSyxFQUFFLEtBQUssRUFBRSxNQUFNLENBQUMsQ0FBQztJQUM1QyxDQUFDO0lBRU8sS0FBSyxDQUFDLE9BQU8sQ0FDbkIsSUFBNEIsRUFDNUIsS0FBWSxFQUNaLE1BQTJCO1FBRTNCLE1BQU0sSUFBSSxHQUFHLENBQUMsSUFBSSxDQUFDLEdBQUcsQ0FBQyxPQUFPLENBQUMsSUFBSSxJQUFJLEVBQUUsQ0FBd0IsQ0FBQztRQUNsRSxNQUFNLE1BQU0sR0FBRyxDQUFBLE1BQU0sYUFBTixNQUFNLHVCQUFOLE1BQU0sQ0FBRSxNQUFNLEtBQUksSUFBSSxDQUFDLE1BQU0sQ0FBQztRQUM3QyxNQUFNLE9BQU8sR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFDLEdBQUcsQ0FBQyxHQUFHLENBQUMsWUFBWSxDQUFDLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDaEUsSUFBSSxDQUFDO1lBQ0gsTUFBTSxJQUFJLENBQUMsbUJBQW1CLENBQUMsSUFBSSxDQUFDLElBQUksRUFBRSxLQUFLLEVBQUUsTUFBTSxFQUFFLE9BQU8sQ0FBQyxDQUFDO1FBQ3BFLENBQUM7UUFBQyxXQUFNLENBQUM7WUFDUCxZQUFZO1FBQ2QsQ0FBQztRQUNELE1BQU0sTUFBTSxHQUFHO1lBQ2IsSUFBSSxFQUFFLENBQUM7WUFDUCxJQUFJLEVBQUUsSUFBSSxDQUFDLGlCQUFpQixDQUFDLGdCQUFnQixDQUFDLElBQUksQ0FBQztZQUNuRCxPQUFPLEVBQUUsSUFBSTtTQUNkLENBQUM7UUFDRixJQUFJLENBQUMsR0FBRyxDQUFDLE1BQU0sR0FBRyxHQUFHLENBQUM7UUFDdEIsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsa0JBQWtCLENBQUM7UUFDbkMsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsTUFBTSxDQUFDO1FBQ3ZCLE9BQU8sTUFBTSxDQUFDO0lBQ2hCLENBQUM7Q0FDRixDQUFBO0FBckRZLGdFQUEwQjtBQUVyQztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNZLDRCQUFtQjt1RUFBQztBQUd6QztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNVLHdCQUFpQjtxRUFBQztBQUdyQztJQURDLElBQUEsYUFBTSxHQUFFOzt1REFDSTtBQUdQO0lBREwsSUFBQSxXQUFJLEVBQUMsT0FBTyxDQUFDO0lBQ0YsV0FBQSxJQUFBLFlBQUssR0FBRSxDQUFBO0lBQVMsV0FBQSxJQUFBLGFBQU0sR0FBRSxDQUFBOzs7O3NEQUVuQztBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsTUFBTSxDQUFDO0lBQ0YsV0FBQSxJQUFBLFlBQUssR0FBRSxDQUFBO0lBQVMsV0FBQSxJQUFBLGFBQU0sR0FBRSxDQUFBOzs7O3FEQUVsQztBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsTUFBTSxDQUFDO0lBQ0YsV0FBQSxJQUFBLFlBQUssR0FBRSxDQUFBO0lBQVMsV0FBQSxJQUFBLGFBQU0sR0FBRSxDQUFBOzs7O3FEQUVsQztBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsTUFBTSxDQUFDO0lBQ0YsV0FBQSxJQUFBLFlBQUssR0FBRSxDQUFBO0lBQVMsV0FBQSxJQUFBLGFBQU0sR0FBRSxDQUFBOzs7O3FEQUVsQztxQ0E1QlUsMEJBQTBCO0lBRnRDLElBQUEsY0FBTyxHQUFFO0lBQ1QsSUFBQSxpQkFBVSxFQUFDLGFBQWEsQ0FBQztHQUNiLDBCQUEwQixDQXFEdEMifQ==