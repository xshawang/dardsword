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
exports.DeviceCollectSettingEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * 全局采集配置（勾选启用的 Bundle）
 */
let DeviceCollectSettingEntity = class DeviceCollectSettingEntity extends base_1.BaseEntity {
};
exports.DeviceCollectSettingEntity = DeviceCollectSettingEntity;
__decorate([
    (0, typeorm_1.Column)({ comment: '配置键', length: 64, unique: true, default: 'default' }),
    __metadata("design:type", String)
], DeviceCollectSettingEntity.prototype, "keyName", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '已启用的 Bundle 列表',
        type: 'json',
        nullable: true,
        transformer: base_1.transformerJson,
    }),
    __metadata("design:type", Array)
], DeviceCollectSettingEntity.prototype, "bundles", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '可编辑的采集目录（bundle/keychain_group/files/dirs）',
        type: 'json',
        nullable: true,
        transformer: base_1.transformerJson,
    }),
    __metadata("design:type", Array)
], DeviceCollectSettingEntity.prototype, "items", void 0);
exports.DeviceCollectSettingEntity = DeviceCollectSettingEntity = __decorate([
    (0, typeorm_1.Entity)('device_collect_setting')
], DeviceCollectSettingEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29sbGVjdC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9lbnRpdHkvY29sbGVjdC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSxpREFBcUU7QUFDckUscUNBQXlDO0FBRXpDOztHQUVHO0FBRUksSUFBTSwwQkFBMEIsR0FBaEMsTUFBTSwwQkFBMkIsU0FBUSxpQkFBVTtDQW1CekQsQ0FBQTtBQW5CWSxnRUFBMEI7QUFFckM7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsTUFBTSxFQUFFLElBQUksRUFBRSxPQUFPLEVBQUUsU0FBUyxFQUFFLENBQUM7OzJEQUN6RDtBQVFoQjtJQU5DLElBQUEsZ0JBQU0sRUFBQztRQUNOLE9BQU8sRUFBRSxnQkFBZ0I7UUFDekIsSUFBSSxFQUFFLE1BQU07UUFDWixRQUFRLEVBQUUsSUFBSTtRQUNkLFdBQVcsRUFBRSxzQkFBZTtLQUM3QixDQUFDOzsyREFDZ0I7QUFRbEI7SUFOQyxJQUFBLGdCQUFNLEVBQUM7UUFDTixPQUFPLEVBQUUsNENBQTRDO1FBQ3JELElBQUksRUFBRSxNQUFNO1FBQ1osUUFBUSxFQUFFLElBQUk7UUFDZCxXQUFXLEVBQUUsc0JBQWU7S0FDN0IsQ0FBQzs7eURBQ1c7cUNBbEJGLDBCQUEwQjtJQUR0QyxJQUFBLGdCQUFNLEVBQUMsd0JBQXdCLENBQUM7R0FDcEIsMEJBQTBCLENBbUJ0QyJ9