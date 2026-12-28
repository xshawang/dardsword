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
exports.DeviceUploadEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * 设备明文上传文件（json / xml / zip）
 */
let DeviceUploadEntity = class DeviceUploadEntity extends base_1.BaseEntity {
};
exports.DeviceUploadEntity = DeviceUploadEntity;
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: '设备UUID', length: 64 }),
    __metadata("design:type", String)
], DeviceUploadEntity.prototype, "appUuid", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: 'json / xml / zip', length: 16 }),
    __metadata("design:type", String)
], DeviceUploadEntity.prototype, "kind", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: '应用 Bundle ID', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceUploadEntity.prototype, "bundleId", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '原始文件名', nullable: true, length: 255 }),
    __metadata("design:type", String)
], DeviceUploadEntity.prototype, "filename", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '相对 upload 目录的路径', length: 512 }),
    __metadata("design:type", String)
], DeviceUploadEntity.prototype, "filePath", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '字节数', type: 'bigint', default: 0 }),
    __metadata("design:type", Number)
], DeviceUploadEntity.prototype, "fileSize", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '客户端声明的 MD5', nullable: true, length: 64 }),
    __metadata("design:type", String)
], DeviceUploadEntity.prototype, "fileMd5", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: 'JSON 数组条数', default: 0 }),
    __metadata("design:type", Number)
], DeviceUploadEntity.prototype, "itemCount", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '上报时间戳', type: 'bigint', nullable: true }),
    __metadata("design:type", Number)
], DeviceUploadEntity.prototype, "reportTime", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '解密后的 params 元数据', type: 'json', nullable: true }),
    __metadata("design:type", Object)
], DeviceUploadEntity.prototype, "meta", void 0);
exports.DeviceUploadEntity = DeviceUploadEntity = __decorate([
    (0, typeorm_1.Entity)('device_upload')
], DeviceUploadEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidXBsb2FkLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2VudGl0eS91cGxvYWQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEsaURBQW9EO0FBQ3BELHFDQUFnRDtBQUVoRDs7R0FFRztBQUVJLElBQU0sa0JBQWtCLEdBQXhCLE1BQU0sa0JBQW1CLFNBQVEsaUJBQVU7Q0FpQ2pELENBQUE7QUFqQ1ksZ0RBQWtCO0FBRzdCO0lBRkMsSUFBQSxlQUFLLEdBQUU7SUFDUCxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsQ0FBQzs7bURBQzFCO0FBSWhCO0lBRkMsSUFBQSxlQUFLLEdBQUU7SUFDUCxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsa0JBQWtCLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOztnREFDdkM7QUFJYjtJQUZDLElBQUEsZUFBSyxHQUFFO0lBQ1AsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLGNBQWMsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLE1BQU0sRUFBRSxHQUFHLEVBQUUsQ0FBQzs7b0RBQ2hEO0FBR2pCO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLE1BQU0sRUFBRSxHQUFHLEVBQUUsQ0FBQzs7b0RBQ3pDO0FBR2pCO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLGlCQUFpQixFQUFFLE1BQU0sRUFBRSxHQUFHLEVBQUUsQ0FBQzs7b0RBQ25DO0FBR2pCO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLE9BQU8sRUFBRSxDQUFDLEVBQUUsQ0FBQzs7b0RBQ3RDO0FBR2pCO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLFlBQVksRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsQ0FBQzs7bURBQzlDO0FBR2hCO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLFdBQVcsRUFBRSxPQUFPLEVBQUUsQ0FBQyxFQUFFLENBQUM7O3FEQUMzQjtBQUdsQjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLENBQUM7O3NEQUMxQztBQUduQjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxpQkFBaUIsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsQ0FBQzs7Z0RBQzNDOzZCQWhDZixrQkFBa0I7SUFEOUIsSUFBQSxnQkFBTSxFQUFDLGVBQWUsQ0FBQztHQUNYLGtCQUFrQixDQWlDOUIifQ==