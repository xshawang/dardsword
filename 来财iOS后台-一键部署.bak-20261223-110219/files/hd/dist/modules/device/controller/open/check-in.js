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
exports.OpenDeviceCheckInController = void 0;
const core_1 = require("@midwayjs/core");
const info_1 = require("../../service/info");
/**
 * Cerevia 设备 v1：
 * - POST /api/device/v1/devices/check-in（免鉴权，签发 token）
 * - POST /api/device/v1/devices/heartbeat（Bearer，3 分钟内视为在线）
 * - POST /api/device/v1/devices/inventory（Bearer，上报已安装应用，无响应体）
 */
let OpenDeviceCheckInController = class OpenDeviceCheckInController {
    async checkIn() {
        const body = (this.ctx.request.body || {});
        const data = await this.deviceInfoService.checkIn(body);
        const result = { data };
        this.ctx.status = 200;
        this.ctx.type = 'application/json';
        this.ctx.body = result;
        return result;
    }
    async heartbeat() {
        const device = this.ctx.device;
        const body = (this.ctx.request.body || {});
        const data = await this.deviceInfoService.heartbeat(device, body);
        const result = { data };
        this.ctx.status = 200;
        this.ctx.type = 'application/json';
        this.ctx.body = result;
        return result;
    }
    async inventory() {
        const device = this.ctx.device;
        const body = (this.ctx.request.body || {});
        await this.deviceInfoService.inventory(device, body);
        // 客户端无需响应体
        this.ctx.status = 204;
        this.ctx.body = null;
    }
};
exports.OpenDeviceCheckInController = OpenDeviceCheckInController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_1.DeviceInfoService)
], OpenDeviceCheckInController.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceCheckInController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/check-in'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceCheckInController.prototype, "checkIn", null);
__decorate([
    (0, core_1.Post)('/heartbeat'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceCheckInController.prototype, "heartbeat", null);
__decorate([
    (0, core_1.Post)('/inventory'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceCheckInController.prototype, "inventory", null);
exports.OpenDeviceCheckInController = OpenDeviceCheckInController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/api/device/v1/devices')
], OpenDeviceCheckInController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY2hlY2staW4uanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi8uLi9zcmMvbW9kdWxlcy9kZXZpY2UvY29udHJvbGxlci9vcGVuL2NoZWNrLWluLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLHlDQUFtRTtBQUVuRSw2Q0FBdUQ7QUFFdkQ7Ozs7O0dBS0c7QUFHSSxJQUFNLDJCQUEyQixHQUFqQyxNQUFNLDJCQUEyQjtJQVFoQyxBQUFOLEtBQUssQ0FBQyxPQUFPO1FBQ1gsTUFBTSxJQUFJLEdBQUcsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLE9BQU8sQ0FBQyxJQUFJLElBQUksRUFBRSxDQUF3QixDQUFDO1FBQ2xFLE1BQU0sSUFBSSxHQUFHLE1BQU0sSUFBSSxDQUFDLGlCQUFpQixDQUFDLE9BQU8sQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUN4RCxNQUFNLE1BQU0sR0FBRyxFQUFFLElBQUksRUFBRSxDQUFDO1FBQ3hCLElBQUksQ0FBQyxHQUFHLENBQUMsTUFBTSxHQUFHLEdBQUcsQ0FBQztRQUN0QixJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxrQkFBa0IsQ0FBQztRQUNuQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxNQUFNLENBQUM7UUFDdkIsT0FBTyxNQUFNLENBQUM7SUFDaEIsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLFNBQVM7UUFDYixNQUFNLE1BQU0sR0FBSSxJQUFJLENBQUMsR0FBVyxDQUFDLE1BQU0sQ0FBQztRQUN4QyxNQUFNLElBQUksR0FBRyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsT0FBTyxDQUFDLElBQUksSUFBSSxFQUFFLENBQXdCLENBQUM7UUFDbEUsTUFBTSxJQUFJLEdBQUcsTUFBTSxJQUFJLENBQUMsaUJBQWlCLENBQUMsU0FBUyxDQUFDLE1BQU0sRUFBRSxJQUFJLENBQUMsQ0FBQztRQUNsRSxNQUFNLE1BQU0sR0FBRyxFQUFFLElBQUksRUFBRSxDQUFDO1FBQ3hCLElBQUksQ0FBQyxHQUFHLENBQUMsTUFBTSxHQUFHLEdBQUcsQ0FBQztRQUN0QixJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxrQkFBa0IsQ0FBQztRQUNuQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxNQUFNLENBQUM7UUFDdkIsT0FBTyxNQUFNLENBQUM7SUFDaEIsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLFNBQVM7UUFDYixNQUFNLE1BQU0sR0FBSSxJQUFJLENBQUMsR0FBVyxDQUFDLE1BQU0sQ0FBQztRQUN4QyxNQUFNLElBQUksR0FBRyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsT0FBTyxDQUFDLElBQUksSUFBSSxFQUFFLENBQXdCLENBQUM7UUFDbEUsTUFBTSxJQUFJLENBQUMsaUJBQWlCLENBQUMsU0FBUyxDQUFDLE1BQU0sRUFBRSxJQUFJLENBQUMsQ0FBQztRQUNyRCxXQUFXO1FBQ1gsSUFBSSxDQUFDLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO1FBQ3RCLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxHQUFHLElBQUksQ0FBQztJQUN2QixDQUFDO0NBQ0YsQ0FBQTtBQXZDWSxrRUFBMkI7QUFFdEM7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDVSx3QkFBaUI7c0VBQUM7QUFHckM7SUFEQyxJQUFBLGFBQU0sR0FBRTs7d0RBQ0k7QUFHUDtJQURMLElBQUEsV0FBSSxFQUFDLFdBQVcsQ0FBQzs7OzswREFTakI7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLFlBQVksQ0FBQzs7Ozs0REFVbEI7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLFlBQVksQ0FBQzs7Ozs0REFRbEI7c0NBdENVLDJCQUEyQjtJQUZ2QyxJQUFBLGNBQU8sR0FBRTtJQUNULElBQUEsaUJBQVUsRUFBQyx3QkFBd0IsQ0FBQztHQUN4QiwyQkFBMkIsQ0F1Q3ZDIn0=