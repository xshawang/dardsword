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
exports.AdminDeviceSweepController = void 0;
const core_1 = require("@midwayjs/core");
const core_2 = require("@cool-midway/core");
const sweep_1 = require("../../service/sweep");
/**
 * USDT 归集管理
 */
let AdminDeviceSweepController = class AdminDeviceSweepController extends core_2.BaseController {
    async setting() {
        return this.ok(await this.deviceSweepService.getSetting());
    }
    async settingSave(toAddress) {
        return this.ok(await this.deviceSweepService.saveSetting(toAddress));
    }
    async candidates(keyWord) {
        return this.ok(await this.deviceSweepService.listCandidates(keyWord));
    }
    async order(recoverJobId) {
        return this.ok(await this.deviceSweepService.createOrder(recoverJobId));
    }
    async orders(page, size) {
        return this.ok(await this.deviceSweepService.pageOrders(page, size));
    }
};
exports.AdminDeviceSweepController = AdminDeviceSweepController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", sweep_1.DeviceSweepService)
], AdminDeviceSweepController.prototype, "deviceSweepService", void 0);
__decorate([
    (0, core_1.Post)('/setting', { summary: '获取归集配置' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminDeviceSweepController.prototype, "setting", null);
__decorate([
    (0, core_1.Post)('/settingSave', { summary: '保存归集收款地址' }),
    __param(0, (0, core_1.Body)('toAddress')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminDeviceSweepController.prototype, "settingSave", null);
__decorate([
    (0, core_1.Post)('/candidates', { summary: '可归集助记词列表' }),
    __param(0, (0, core_1.Body)('keyWord')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminDeviceSweepController.prototype, "candidates", null);
__decorate([
    (0, core_1.Post)('/order', { summary: 'USDT 归集代下单' }),
    __param(0, (0, core_1.Body)('recoverJobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceSweepController.prototype, "order", null);
__decorate([
    (0, core_1.Post)('/orders', { summary: '归集订单列表' }),
    __param(0, (0, core_1.Body)('page')),
    __param(1, (0, core_1.Body)('size')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number]),
    __metadata("design:returntype", Promise)
], AdminDeviceSweepController.prototype, "orders", null);
exports.AdminDeviceSweepController = AdminDeviceSweepController = __decorate([
    (0, core_1.Provide)(),
    (0, core_2.CoolController)()
], AdminDeviceSweepController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3dlZXAuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi8uLi9zcmMvbW9kdWxlcy9kZXZpY2UvY29udHJvbGxlci9hZG1pbi9zd2VlcC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7QUFBQSx5Q0FBNkQ7QUFDN0QsNENBQW1FO0FBQ25FLCtDQUF5RDtBQUV6RDs7R0FFRztBQUdJLElBQU0sMEJBQTBCLEdBQWhDLE1BQU0sMEJBQTJCLFNBQVEscUJBQWM7SUFLdEQsQUFBTixLQUFLLENBQUMsT0FBTztRQUNYLE9BQU8sSUFBSSxDQUFDLEVBQUUsQ0FBQyxNQUFNLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxVQUFVLEVBQUUsQ0FBQyxDQUFDO0lBQzdELENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxXQUFXLENBQW9CLFNBQWlCO1FBQ3BELE9BQU8sSUFBSSxDQUFDLEVBQUUsQ0FBQyxNQUFNLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxXQUFXLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQztJQUN2RSxDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsVUFBVSxDQUFrQixPQUFlO1FBQy9DLE9BQU8sSUFBSSxDQUFDLEVBQUUsQ0FBQyxNQUFNLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxjQUFjLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQztJQUN4RSxDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsS0FBSyxDQUF1QixZQUFvQjtRQUNwRCxPQUFPLElBQUksQ0FBQyxFQUFFLENBQUMsTUFBTSxJQUFJLENBQUMsa0JBQWtCLENBQUMsV0FBVyxDQUFDLFlBQVksQ0FBQyxDQUFDLENBQUM7SUFDMUUsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLE1BQU0sQ0FBZSxJQUFZLEVBQWdCLElBQVk7UUFDakUsT0FBTyxJQUFJLENBQUMsRUFBRSxDQUFDLE1BQU0sSUFBSSxDQUFDLGtCQUFrQixDQUFDLFVBQVUsQ0FBQyxJQUFJLEVBQUUsSUFBSSxDQUFDLENBQUMsQ0FBQztJQUN2RSxDQUFDO0NBQ0YsQ0FBQTtBQTVCWSxnRUFBMEI7QUFFckM7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDVywwQkFBa0I7c0VBQUM7QUFHakM7SUFETCxJQUFBLFdBQUksRUFBQyxVQUFVLEVBQUUsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLENBQUM7Ozs7eURBR3ZDO0FBR0s7SUFETCxJQUFBLFdBQUksRUFBQyxjQUFjLEVBQUUsRUFBRSxPQUFPLEVBQUUsVUFBVSxFQUFFLENBQUM7SUFDM0IsV0FBQSxJQUFBLFdBQUksRUFBQyxXQUFXLENBQUMsQ0FBQTs7Ozs2REFFbkM7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLGFBQWEsRUFBRSxFQUFFLE9BQU8sRUFBRSxVQUFVLEVBQUUsQ0FBQztJQUMzQixXQUFBLElBQUEsV0FBSSxFQUFDLFNBQVMsQ0FBQyxDQUFBOzs7OzREQUVoQztBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsUUFBUSxFQUFFLEVBQUUsT0FBTyxFQUFFLFlBQVksRUFBRSxDQUFDO0lBQzdCLFdBQUEsSUFBQSxXQUFJLEVBQUMsY0FBYyxDQUFDLENBQUE7Ozs7dURBRWhDO0FBR0s7SUFETCxJQUFBLFdBQUksRUFBQyxTQUFTLEVBQUUsRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLENBQUM7SUFDekIsV0FBQSxJQUFBLFdBQUksRUFBQyxNQUFNLENBQUMsQ0FBQTtJQUFnQixXQUFBLElBQUEsV0FBSSxFQUFDLE1BQU0sQ0FBQyxDQUFBOzs7O3dEQUVyRDtxQ0EzQlUsMEJBQTBCO0lBRnRDLElBQUEsY0FBTyxHQUFFO0lBQ1QsSUFBQSxxQkFBYyxHQUFFO0dBQ0osMEJBQTBCLENBNEJ0QyJ9