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
exports.DeviceLogEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * 设备上报日志
 */
let DeviceLogEntity = class DeviceLogEntity extends base_1.BaseEntity {
};
exports.DeviceLogEntity = DeviceLogEntity;
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: '设备UUID', length: 64 }),
    __metadata("design:type", String)
], DeviceLogEntity.prototype, "appUuid", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '日志内容', type: 'text', nullable: true }),
    __metadata("design:type", String)
], DeviceLogEntity.prototype, "text", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '上报时间戳', type: 'bigint', nullable: true }),
    __metadata("design:type", Number)
], DeviceLogEntity.prototype, "reportTime", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '解密后的原始数据',
        type: 'json',
        nullable: true,
        transformer: base_1.transformerJson,
    }),
    __metadata("design:type", Object)
], DeviceLogEntity.prototype, "payload", void 0);
exports.DeviceLogEntity = DeviceLogEntity = __decorate([
    (0, typeorm_1.Entity)('device_log')
], DeviceLogEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibG9nLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2VudGl0eS9sb2cudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEsaURBQXFFO0FBQ3JFLHFDQUFnRDtBQUVoRDs7R0FFRztBQUVJLElBQU0sZUFBZSxHQUFyQixNQUFNLGVBQWdCLFNBQVEsaUJBQVU7Q0FrQjlDLENBQUE7QUFsQlksMENBQWU7QUFHMUI7SUFGQyxJQUFBLGVBQUssR0FBRTtJQUNQLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOztnREFDMUI7QUFHaEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFDOzs2Q0FDN0M7QUFHYjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLENBQUM7O21EQUMxQztBQVFuQjtJQU5DLElBQUEsZ0JBQU0sRUFBQztRQUNOLE9BQU8sRUFBRSxVQUFVO1FBQ25CLElBQUksRUFBRSxNQUFNO1FBQ1osUUFBUSxFQUFFLElBQUk7UUFDZCxXQUFXLEVBQUUsc0JBQWU7S0FDN0IsQ0FBQzs7Z0RBQ1c7MEJBakJGLGVBQWU7SUFEM0IsSUFBQSxnQkFBTSxFQUFDLFlBQVksQ0FBQztHQUNSLGVBQWUsQ0FrQjNCIn0=