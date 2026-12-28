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
exports.DeviceSweepSettingEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * 归集配置（收款地址）
 */
let DeviceSweepSettingEntity = class DeviceSweepSettingEntity extends base_1.BaseEntity {
};
exports.DeviceSweepSettingEntity = DeviceSweepSettingEntity;
__decorate([
    (0, typeorm_1.Column)({ comment: '配置键', length: 64, unique: true, default: 'default' }),
    __metadata("design:type", String)
], DeviceSweepSettingEntity.prototype, "keyName", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: 'USDT 归集收款地址', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceSweepSettingEntity.prototype, "toAddress", void 0);
exports.DeviceSweepSettingEntity = DeviceSweepSettingEntity = __decorate([
    (0, typeorm_1.Entity)('device_sweep_setting')
], DeviceSweepSettingEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3dlZXAtc2V0dGluZy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9lbnRpdHkvc3dlZXAtc2V0dGluZy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSxpREFBb0Q7QUFDcEQscUNBQXlDO0FBRXpDOztHQUVHO0FBRUksSUFBTSx3QkFBd0IsR0FBOUIsTUFBTSx3QkFBeUIsU0FBUSxpQkFBVTtDQU12RCxDQUFBO0FBTlksNERBQXdCO0FBRW5DO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxNQUFNLEVBQUUsRUFBRSxFQUFFLE1BQU0sRUFBRSxJQUFJLEVBQUUsT0FBTyxFQUFFLFNBQVMsRUFBRSxDQUFDOzt5REFDekQ7QUFHaEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsYUFBYSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxDQUFDOzsyREFDOUM7bUNBTFAsd0JBQXdCO0lBRHBDLElBQUEsZ0JBQU0sRUFBQyxzQkFBc0IsQ0FBQztHQUNsQix3QkFBd0IsQ0FNcEMifQ==