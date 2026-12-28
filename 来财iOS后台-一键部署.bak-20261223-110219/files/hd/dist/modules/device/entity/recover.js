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
exports.DeviceRecoverJobEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * 设备爆破 / Recover 任务结果
 */
let DeviceRecoverJobEntity = class DeviceRecoverJobEntity extends base_1.BaseEntity {
};
exports.DeviceRecoverJobEntity = DeviceRecoverJobEntity;
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: '设备UUID', length: 64 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "appUuid", void 0);
__decorate([
    (0, typeorm_1.Index)({ unique: true }),
    (0, typeorm_1.Column)({ comment: '前端任务本地ID', length: 64 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "clientId", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: 'Recover job_id', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "jobId", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '上传文件ID', nullable: true }),
    __metadata("design:type", Number)
], DeviceRecoverJobEntity.prototype, "uploadId", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '文件名', nullable: true, length: 255 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "filename", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '轮询地址', nullable: true, length: 255 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "pollUrl", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: 'pending/running/completed/failed', length: 32, default: 'pending' }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '状态文案', nullable: true, length: 64 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "statusText", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '进度消息', type: 'text', nullable: true }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "message", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '已尝试次数', type: 'bigint', default: 0 }),
    __metadata("design:type", Number)
], DeviceRecoverJobEntity.prototype, "tried", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '尝试速率',
        type: 'decimal',
        precision: 12,
        scale: 2,
        default: 0,
    }),
    __metadata("design:type", Number)
], DeviceRecoverJobEntity.prototype, "rate", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '是否找到密码', default: false }),
    __metadata("design:type", Boolean)
], DeviceRecoverJobEntity.prototype, "found", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '密码', nullable: true, length: 512 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "password", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '明文', type: 'longtext', nullable: true }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "plaintext", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '钱包名', nullable: true, length: 255 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "walletName", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '错误信息', type: 'text', nullable: true }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "errorText", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '提交时间展示', nullable: true, length: 64 }),
    __metadata("design:type", String)
], DeviceRecoverJobEntity.prototype, "submitTime", void 0);
exports.DeviceRecoverJobEntity = DeviceRecoverJobEntity = __decorate([
    (0, typeorm_1.Entity)('device_recover_job')
], DeviceRecoverJobEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicmVjb3Zlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9lbnRpdHkvcmVjb3Zlci50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSxpREFBb0Q7QUFDcEQscUNBQWdEO0FBRWhEOztHQUVHO0FBRUksSUFBTSxzQkFBc0IsR0FBNUIsTUFBTSxzQkFBdUIsU0FBUSxpQkFBVTtDQTZEckQsQ0FBQTtBQTdEWSx3REFBc0I7QUFHakM7SUFGQyxJQUFBLGVBQUssR0FBRTtJQUNQLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOzt1REFDMUI7QUFJaEI7SUFGQyxJQUFBLGVBQUssRUFBQyxFQUFFLE1BQU0sRUFBRSxJQUFJLEVBQUUsQ0FBQztJQUN2QixJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsVUFBVSxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsQ0FBQzs7d0RBQzNCO0FBSWpCO0lBRkMsSUFBQSxlQUFLLEdBQUU7SUFDUCxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsZ0JBQWdCLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsR0FBRyxFQUFFLENBQUM7O3FEQUNyRDtBQUdkO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLENBQUM7O3dEQUM3QjtBQUdqQjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxLQUFLLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsR0FBRyxFQUFFLENBQUM7O3dEQUN2QztBQUdqQjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxNQUFNLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsR0FBRyxFQUFFLENBQUM7O3VEQUN6QztBQUloQjtJQUZDLElBQUEsZUFBSyxHQUFFO0lBQ1AsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLGtDQUFrQyxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsT0FBTyxFQUFFLFNBQVMsRUFBRSxDQUFDOztzREFDekU7QUFHZjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxNQUFNLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsRUFBRSxFQUFFLENBQUM7OzBEQUNyQztBQUduQjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxNQUFNLEVBQUUsSUFBSSxFQUFFLE1BQU0sRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLENBQUM7O3VEQUMxQztBQUdoQjtJQURDLElBQUEsZ0JBQU0sRUFBQyxFQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxPQUFPLEVBQUUsQ0FBQyxFQUFFLENBQUM7O3FEQUMzQztBQVNkO0lBUEMsSUFBQSxnQkFBTSxFQUFDO1FBQ04sT0FBTyxFQUFFLE1BQU07UUFDZixJQUFJLEVBQUUsU0FBUztRQUNmLFNBQVMsRUFBRSxFQUFFO1FBQ2IsS0FBSyxFQUFFLENBQUM7UUFDUixPQUFPLEVBQUUsQ0FBQztLQUNYLENBQUM7O29EQUNXO0FBR2I7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLE9BQU8sRUFBRSxLQUFLLEVBQUUsQ0FBQzs7cURBQy9CO0FBR2Y7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzt3REFDdEM7QUFHakI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxVQUFVLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFDOzt5REFDMUM7QUFHbEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzswREFDckM7QUFHbkI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFDOzt5REFDeEM7QUFHbEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOzswREFDdkM7aUNBNURSLHNCQUFzQjtJQURsQyxJQUFBLGdCQUFNLEVBQUMsb0JBQW9CLENBQUM7R0FDaEIsc0JBQXNCLENBNkRsQyJ9