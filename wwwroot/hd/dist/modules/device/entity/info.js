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
exports.DeviceInfoEntity = void 0;
const base_1 = require("../../base/entity/base");
const typeorm_1 = require("typeorm");
/**
 * 设备上报信息
 */
let DeviceInfoEntity = class DeviceInfoEntity extends base_1.BaseEntity {
};
exports.DeviceInfoEntity = DeviceInfoEntity;
__decorate([
    (0, typeorm_1.Index)({ unique: true }),
    (0, typeorm_1.Column)({ comment: '设备UUID', length: 64 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "appUuid", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '应用版本', nullable: true, length: 32 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "appVersion", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '应用包名', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "appPac", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '设备型号', nullable: true, length: 64 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "machine", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '系统版本', nullable: true, length: 32 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "iosVersion", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '上报时间戳', type: 'bigint', nullable: true }),
    __metadata("design:type", Number)
], DeviceInfoEntity.prototype, "reportTime", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '解密后的原始数据',
        type: 'json',
        nullable: true,
        transformer: base_1.transformerJson,
    }),
    __metadata("design:type", Object)
], DeviceInfoEntity.prototype, "payload", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '漏洞利用总开关', default: false }),
    __metadata("design:type", Boolean)
], DeviceInfoEntity.prototype, "exploitEnabled", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '是否定期重复执行利用', default: false }),
    __metadata("design:type", Boolean)
], DeviceInfoEntity.prototype, "exploitRepeatEnabled", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '测试模式开关', default: false }),
    __metadata("design:type", Boolean)
], DeviceInfoEntity.prototype, "exploitTest", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '是否回传应用日志', default: false }),
    __metadata("design:type", Boolean)
], DeviceInfoEntity.prototype, "appLogReportEnabled", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '重复间隔（秒）', default: 86400 }),
    __metadata("design:type", Number)
], DeviceInfoEntity.prototype, "exploitRepeatInterval", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '版本闸门，达到该版本即关闭利用能力',
        nullable: true,
        length: 64,
        default: '',
    }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "minCloseExploitVersion", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '下发给客户端的 config.version，重新下发时递增',
        length: 32,
        default: '1.0.0',
    }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "configVersion", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: '已安装应用 Bundle 列表',
        type: 'json',
        nullable: true,
        transformer: base_1.transformerJson,
    }),
    __metadata("design:type", Array)
], DeviceInfoEntity.prototype, "installedApps", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '已安装应用数量', default: 0 }),
    __metadata("design:type", Number)
], DeviceInfoEntity.prototype, "appsCount", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '应用列表上报时间戳', type: 'bigint', nullable: true }),
    __metadata("design:type", Number)
], DeviceInfoEntity.prototype, "appsTime", void 0);
__decorate([
    (0, typeorm_1.Index)({ unique: true }),
    (0, typeorm_1.Column)({
        comment: '安装标识 installationId（check-in）',
        nullable: true,
        length: 128,
    }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "installationId", void 0);
__decorate([
    (0, typeorm_1.Index)({ unique: true }),
    (0, typeorm_1.Column)({
        comment: '设备编码 deviceCode',
        nullable: true,
        length: 64,
    }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "deviceCode", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '渠道 ID', nullable: true, length: 64 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "channelId", void 0);
__decorate([
    (0, typeorm_1.Column)({ comment: '设备名称', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "deviceName", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: 'accessToken', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "accessToken", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: 'accessToken 过期时间 ISO',
        nullable: true,
        length: 40,
    }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "accessTokenExpiresAt", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ comment: 'refreshToken', nullable: true, length: 128 }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "refreshToken", void 0);
__decorate([
    (0, typeorm_1.Column)({
        comment: 'refreshToken 过期时间 ISO',
        nullable: true,
        length: 40,
    }),
    __metadata("design:type", String)
], DeviceInfoEntity.prototype, "refreshTokenExpiresAt", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({
        comment: '最近心跳时间戳（毫秒），3 分钟内视为在线',
        type: 'bigint',
        nullable: true,
    }),
    __metadata("design:type", Number)
], DeviceInfoEntity.prototype, "heartbeatAt", void 0);
exports.DeviceInfoEntity = DeviceInfoEntity = __decorate([
    (0, typeorm_1.Entity)('device_info')
], DeviceInfoEntity);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5mby5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9lbnRpdHkvaW5mby50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSxpREFBcUU7QUFDckUscUNBQWdEO0FBRWhEOztHQUVHO0FBRUksSUFBTSxnQkFBZ0IsR0FBdEIsTUFBTSxnQkFBaUIsU0FBUSxpQkFBVTtDQTJIL0MsQ0FBQTtBQTNIWSw0Q0FBZ0I7QUFHM0I7SUFGQyxJQUFBLGVBQUssRUFBQyxFQUFFLE1BQU0sRUFBRSxJQUFJLEVBQUUsQ0FBQztJQUN2QixJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsQ0FBQzs7aURBQzFCO0FBR2hCO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLE1BQU0sRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsQ0FBQzs7b0RBQ3JDO0FBR25CO0lBREMsSUFBQSxnQkFBTSxFQUFDLEVBQUUsT0FBTyxFQUFFLE1BQU0sRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLE1BQU0sRUFBRSxHQUFHLEVBQUUsQ0FBQzs7Z0RBQzFDO0FBR2Y7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOztpREFDeEM7QUFHaEI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxDQUFDOztvREFDckM7QUFHbkI7SUFEQyxJQUFBLGdCQUFNLEVBQUMsRUFBRSxPQUFPLEVBQUUsT0FBTyxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFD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