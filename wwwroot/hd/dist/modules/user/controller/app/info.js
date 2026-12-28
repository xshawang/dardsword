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
exports.AppUserInfoController = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const info_1 = require("../../service/info");
const info_2 = require("../../entity/info");
/**
 * 用户信息
 */
let AppUserInfoController = class AppUserInfoController extends core_1.BaseController {
    async person() {
        return this.ok(await this.userInfoService.person(this.ctx.user.id));
    }
    async updatePerson(body) {
        return this.ok(await this.userInfoService.updatePerson(this.ctx.user.id, body));
    }
    async updatePassword(password, code) {
        await this.userInfoService.updatePassword(this.ctx.user.id, password, code);
        return this.ok();
    }
    async logoff() {
        await this.userInfoService.logoff(this.ctx.user.id);
        return this.ok();
    }
    async bindPhone(phone, code) {
        await this.userInfoService.bindPhone(this.ctx.user.id, phone, code);
        return this.ok();
    }
    async miniPhone(body) {
        const { code, encryptedData, iv } = body;
        return this.ok(await this.userInfoService.miniPhone(this.ctx.user.id, code, encryptedData, iv));
    }
};
exports.AppUserInfoController = AppUserInfoController;
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", Object)
], AppUserInfoController.prototype, "ctx", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", info_1.UserInfoService)
], AppUserInfoController.prototype, "userInfoService", void 0);
__decorate([
    (0, core_2.Get)('/person', { summary: '获取用户信息' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AppUserInfoController.prototype, "person", null);
__decorate([
    (0, core_2.Post)('/updatePerson', { summary: '更新用户信息' }),
    __param(0, (0, core_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AppUserInfoController.prototype, "updatePerson", null);
__decorate([
    (0, core_2.Post)('/updatePassword', { summary: '更新用户密码' }),
    __param(0, (0, core_2.Body)('password')),
    __param(1, (0, core_2.Body)('code')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AppUserInfoController.prototype, "updatePassword", null);
__decorate([
    (0, core_2.Post)('/logoff', { summary: '注销' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AppUserInfoController.prototype, "logoff", null);
__decorate([
    (0, core_2.Post)('/bindPhone', { summary: '绑定手机号' }),
    __param(0, (0, core_2.Body)('phone')),
    __param(1, (0, core_2.Body)('code')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AppUserInfoController.prototype, "bindPhone", null);
__decorate([
    (0, core_2.Post)('/miniPhone', { summary: '绑定小程序手机号' }),
    __param(0, (0, core_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AppUserInfoController.prototype, "miniPhone", null);
exports.AppUserInfoController = AppUserInfoController = __decorate([
    (0, core_1.CoolController)({
        api: [],
        entity: info_2.UserInfoEntity,
    })
], AppUserInfoController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5mby5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL3VzZXIvY29udHJvbGxlci9hcHAvaW5mby50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7QUFBQSw0Q0FBbUU7QUFDbkUseUNBQXlEO0FBQ3pELDZDQUFxRDtBQUNyRCw0Q0FBbUQ7QUFFbkQ7O0dBRUc7QUFLSSxJQUFNLHFCQUFxQixHQUEzQixNQUFNLHFCQUFzQixTQUFRLHFCQUFjO0lBUWpELEFBQU4sS0FBSyxDQUFDLE1BQU07UUFDVixPQUFPLElBQUksQ0FBQyxFQUFFLENBQUMsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDO0lBQ3RFLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxZQUFZLENBQVMsSUFBSTtRQUM3QixPQUFPLElBQUksQ0FBQyxFQUFFLENBQ1osTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLFlBQVksQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxFQUFFLEVBQUUsSUFBSSxDQUFDLENBQ2hFLENBQUM7SUFDSixDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsY0FBYyxDQUNBLFFBQWdCLEVBQ3BCLElBQVk7UUFFMUIsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLGNBQWMsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxFQUFFLEVBQUUsUUFBUSxFQUFFLElBQUksQ0FBQyxDQUFDO1FBQzVFLE9BQU8sSUFBSSxDQUFDLEVBQUUsRUFBRSxDQUFDO0lBQ25CLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxNQUFNO1FBQ1YsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxFQUFFLENBQUMsQ0FBQztRQUNwRCxPQUFPLElBQUksQ0FBQyxFQUFFLEVBQUUsQ0FBQztJQUNuQixDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsU0FBUyxDQUFnQixLQUFhLEVBQWdCLElBQVk7UUFDdEUsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLFNBQVMsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxFQUFFLEVBQUUsS0FBSyxFQUFFLElBQUksQ0FBQyxDQUFDO1FBQ3BFLE9BQU8sSUFBSSxDQUFDLEVBQUUsRUFBRSxDQUFDO0lBQ25CLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxTQUFTLENBQVMsSUFBSTtRQUMxQixNQUFNLEVBQUUsSUFBSSxFQUFFLGFBQWEsRUFBRSxFQUFFLEVBQUUsR0FBRyxJQUFJLENBQUM7UUFDekMsT0FBTyxJQUFJLENBQUMsRUFBRSxDQUNaLE1BQU0sSUFBSSxDQUFDLGVBQWUsQ0FBQyxTQUFTLENBQ2xDLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxDQUFDLEVBQUUsRUFDaEIsSUFBSSxFQUNKLGFBQWEsRUFDYixFQUFFLENBQ0gsQ0FDRixDQUFDO0lBQ0osQ0FBQztDQUNGLENBQUE7QUFwRFksc0RBQXFCO0FBRWhDO0lBREMsSUFBQSxhQUFNLEdBQUU7O2tEQUNMO0FBR0o7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDUSxzQkFBZTs4REFBQztBQUczQjtJQURMLElBQUEsVUFBRyxFQUFDLFNBQVMsRUFBRSxFQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsQ0FBQzs7OzttREFHckM7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLGVBQWUsRUFBRSxFQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsQ0FBQztJQUN6QixXQUFBLElBQUEsV0FBSSxHQUFFLENBQUE7Ozs7eURBSXpCO0FBR0s7SUFETCxJQUFBLFdBQUksRUFBQyxpQkFBaUIsRUFBRSxFQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsQ0FBQztJQUU1QyxXQUFBLElBQUEsV0FBSSxFQUFDLFVBQVUsQ0FBQyxDQUFBO0lBQ2hCLFdBQUEsSUFBQSxXQUFJLEVBQUMsTUFBTSxDQUFDLENBQUE7Ozs7MkRBSWQ7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLFNBQVMsRUFBRSxFQUFFLE9BQU8sRUFBRSxJQUFJLEVBQUUsQ0FBQzs7OzttREFJbEM7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLFlBQVksRUFBRSxFQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsQ0FBQztJQUN4QixXQUFBLElBQUEsV0FBSSxFQUFDLE9BQU8sQ0FBQyxDQUFBO0lBQWlCLFdBQUEsSUFBQSxXQUFJLEVBQUMsTUFBTSxDQUFDLENBQUE7Ozs7c0RBRzFEO0FBR0s7SUFETCxJQUFBLFdBQUksRUFBQyxZQUFZLEVBQUUsRUFBRSxPQUFPLEVBQUUsVUFBVSxFQUFFLENBQUM7SUFDM0IsV0FBQSxJQUFBLFdBQUksR0FBRSxDQUFBOzs7O3NEQVV0QjtnQ0FuRFUscUJBQXFCO0lBSmpDLElBQUEscUJBQWMsRUFBQztRQUNkLEdBQUcsRUFBRSxFQUFFO1FBQ1AsTUFBTSxFQUFFLHFCQUFjO0tBQ3ZCLENBQUM7R0FDVyxxQkFBcUIsQ0FvRGpDIn0=