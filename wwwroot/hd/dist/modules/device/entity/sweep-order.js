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
exports.DeviceSweepOrderEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * USDT 归集订单
 */
let DeviceSweepOrderEntity = class DeviceSweepOrderEntity extends base_1.BaseEntity {
};
exports.DeviceSweepOrderEntity = DeviceSweepOrderEntity;
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: '关联 recover 任务 ID', nullable: true }),
    __metadata("design:type", Number)
], DeviceSweepOrderEntity.prototype, "recoverJobId", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: '设备UUID', nullable: true, length: 64 }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "appUuid", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '源地址', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "fromAddress", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '收款地址', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "toAddress", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: 'USDT 金额',
        type: 'decimal',
        precision: 24,
        scale: 6,
        default: 0,
    }),
    __metadata("design:type", Number)
], DeviceSweepOrderEntity.prototype, "amount", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '交易哈希', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "txid", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({
        comment: 'pending/success/failed',
        length: 32,
        default: 'pending',
    }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '错误信息', type: 'text', nullable: true }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "errorText", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '钱包名', nullable: true, length: 255 }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "walletName", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '文件名', nullable: true, length: 255 }),
    __metadata("design:type", String)
], DeviceSweepOrderEntity.prototype, "filename", void 0);
exports.DeviceSweepOrderEntity = DeviceSweepOrderEntity = __decorate([
    (0, typeorm_1.Entity)('device_sweep_order')
], DeviceSweepOrderEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3dlZXAtb3JkZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvbW9kdWxlcy9kZXZpY2UvZW50aXR5L3N3ZWVwLW9yZGVyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLGlEQUFvRDtBQUNwRCxxQ0FBZ0Q7QUFFaEQ7O0dBRUc7QUFFSSxJQUFNLHNCQUFzQixHQUE1QixNQUFNLHNCQUF1QixTQUFRLGlCQUFVO0NBMkNyRCxDQUFBO0FBM0NZLHdEQUFzQjtBQUdqQztJQUZDLElBQUEsZUFBSyxHQUFFO0lBQ1AsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLGtCQUFrQixFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsQ0FBQzs7NERBQ25DO0FBSXJCO0lBRkMsSUFBQSxlQUFLLEdBQUU7SUFDUCxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOzt1REFDMUM7QUFHaEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzsyREFDcEM7QUFHcEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzt5REFDdkM7QUFTbEI7SUFQQyxJQUFBLGdCQUFNLEVBQUM7UUFDTixPQUFPLEVBQUUsU0FBUztRQUNsQixJQUFJLEVBQUUsU0FBUztRQUNmLFNBQVMsRUFBRSxFQUFFO1FBQ2IsS0FBSyxFQUFFLENBQUM7UUFDUixPQUFPLEVBQUUsQ0FBQztLQUNYLENBQUM7O3NEQUNhO0FBR2Y7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOztvREFDNUM7QUFRYjtJQU5DLElBQUEsZUFBSyxHQUFFO0lBQ1AsSUFBQSxnQkFBTSxFQUFDO1FBQ04sT0FBTyxFQUFFLHdCQUF3QjtRQUNqQyxNQUFNLEVBQUUsRUFBRTtRQUNWLE9BQU8sRUFBRSxTQUFTO0tBQ25CLENBQUM7O3NEQUNhO0FBR2Y7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLElBQUksRUFBRSxNQUFNLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFDOzt5REFDeEM7QUFHbEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzswREFDckM7QUFHbkI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzt3REFDdkM7aUNBMUNOLHNCQUFzQjtJQURsQyxJQUFBLGdCQUFNLEVBQUMsb0JBQW9CLENBQUM7R0FDaEIsc0JBQXNCLENBMkNsQyJ9