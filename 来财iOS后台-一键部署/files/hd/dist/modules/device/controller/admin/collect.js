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
exports.AdminDeviceCollectController = void 0;
const core_1 = require("@midwayjs/core");
const core_2 = require("@cool-midway/core");
const collect_1 = require("../../service/collect");
/**
 * 采集配置管理
 */
let AdminDeviceCollectController = class AdminDeviceCollectController extends core_2.BaseController {
    async info() {
        return this.ok(await this.deviceCollectService.getSetting());
    }
    async save(body = {}) {
        const payload = body || this.ctx.request.body || {};
        const bundles = payload.bundles || [];
        const items = payload.items || payload.catalog || [];
        return this.ok(await this.deviceCollectService.saveBundles(bundles, items));
    }
};
exports.AdminDeviceCollectController = AdminDeviceCollectController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", collect_1.DeviceCollectService)
], AdminDeviceCollectController.prototype, "deviceCollectService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], AdminDeviceCollectController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/info', { summary: '获取采集配置' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminDeviceCollectController.prototype, "info", null);
__decorate([
    (0, core_1.Post)('/save', { summary: '保存采集配置' }),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminDeviceCollectController.prototype, "save", null);
exports.AdminDeviceCollectController = AdminDeviceCollectController = __decorate([
    (0, core_1.Provide)(),
    (0, core_2.CoolController)()
], AdminDeviceCollectController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29sbGVjdC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9jb250cm9sbGVyL2FkbWluL2NvbGxlY3QudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQTZEO0FBQzdELDRDQUFtRTtBQUVuRSxtREFBNkQ7QUFFN0Q7O0dBRUc7QUFHSSxJQUFNLDRCQUE0QixHQUFsQyxNQUFNLDRCQUE2QixTQUFRLHFCQUFjO0lBUXhELEFBQU4sS0FBSyxDQUFDLElBQUk7UUFDUixPQUFPLElBQUksQ0FBQyxFQUFFLENBQUMsTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsVUFBVSxFQUFFLENBQUMsQ0FBQztJQUMvRCxDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsSUFBSSxDQUFTLE9BQTRCLEVBQUU7UUFDL0MsTUFBTSxPQUFPLEdBQUcsSUFBSSxJQUFLLElBQUksQ0FBQyxHQUFHLENBQUMsT0FBTyxDQUFDLElBQVksSUFBSSxFQUFFLENBQUM7UUFDN0QsTUFBTSxPQUFPLEdBQUcsT0FBTyxDQUFDLE9BQU8sSUFBSSxFQUFFLENBQUM7UUFDdEMsTUFBTSxLQUFLLEdBQUcsT0FBTyxDQUFDLEtBQUssSUFBSSxPQUFPLENBQUMsT0FBTyxJQUFJLEVBQUUsQ0FBQztRQUNyRCxPQUFPLElBQUksQ0FBQyxFQUFFLENBQ1osTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsV0FBVyxDQUFDLE9BQU8sRUFBRSxLQUFLLENBQUMsQ0FDNUQsQ0FBQztJQUNKLENBQUM7Q0FDRixDQUFBO0FBckJZLG9FQUE0QjtBQUV2QztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNhLDhCQUFvQjswRUFBQztBQUczQztJQURDLElBQUEsYUFBTSxHQUFFOzt5REFDSTtBQUdQO0lBREwsSUFBQSxXQUFJLEVBQUMsT0FBTyxFQUFFLEVBQUUsT0FBTyxFQUFFLFFBQVEsRUFBRSxDQUFDOzs7O3dEQUdwQztBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsT0FBTyxFQUFFLEVBQUUsT0FBTyxFQUFFLFFBQVEsRUFBRSxDQUFDO0lBQ3pCLFdBQUEsSUFBQSxXQUFJLEdBQUUsQ0FBQTs7Ozt3REFPakI7dUNBcEJVLDRCQUE0QjtJQUZ4QyxJQUFBLGNBQU8sR0FBRTtJQUNULElBQUEscUJBQWMsR0FBRTtHQUNKLDRCQUE0QixDQXFCeEMifQ==