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
exports.UserInfoService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const md5 = require("md5");
const typeorm_2 = require("typeorm");
const uuid_1 = require("uuid");
const info_1 = require("../../plugin/service/info");
const info_2 = require("../entity/info");
const sms_1 = require("./sms");
const wx_1 = require("./wx");
/**
 * 用户信息
 */
let UserInfoService = class UserInfoService extends core_1.BaseService {
    /**
     * 绑定小程序手机号
     * @param userId
     * @param code
     * @param encryptedData
     * @param iv
     */
    async miniPhone(userId, code, encryptedData, iv) {
        const phone = await this.userWxService.miniPhone(code, encryptedData, iv);
        await this.userInfoEntity.update({ id: (0, typeorm_2.Equal)(userId) }, { phone });
        return phone;
    }
    /**
     * 获取用户信息
     * @param id
     * @returns
     */
    async person(id) {
        const info = await this.userInfoEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        delete info.password;
        return info;
    }
    /**
     * 注销
     * @param userId
     */
    async logoff(userId) {
        await this.userInfoEntity.update({ id: userId }, {
            status: 2,
            phone: null,
            unionid: null,
            nickName: `已注销-00${userId}`,
            avatarUrl: null,
        });
    }
    /**
     * 更新用户信息
     * @param id
     * @param param
     * @returns
     */
    async updatePerson(id, param) {
        const info = await this.person(id);
        if (!info)
            throw new core_1.CoolCommException('用户不存在');
        try {
            // 修改了头像要重新处理
            if (param.avatarUrl && info.avatarUrl != param.avatarUrl) {
                const file = await this.pluginService.getInstance('upload');
                param.avatarUrl = await file.downAndUpload(param.avatarUrl, (0, uuid_1.v1)() + '.png');
            }
        }
        catch (err) { }
        try {
            return await this.userInfoEntity.update({ id }, param);
        }
        catch (err) {
            throw new core_1.CoolCommException('更新失败，参数错误或者手机号已存在');
        }
    }
    /**
     * 更新密码
     * @param userId
     * @param password
     * @param 验证码
     */
    async updatePassword(userId, password, code) {
        const user = await this.userInfoEntity.findOneBy({ id: userId });
        const check = await this.userSmsService.checkCode(user.phone, code);
        if (!check) {
            throw new core_1.CoolCommException('验证码错误');
        }
        await this.userInfoEntity.update(user.id, { password: md5(password) });
    }
    /**
     * 绑定手机号
     * @param userId
     * @param phone
     * @param code
     */
    async bindPhone(userId, phone, code) {
        const check = await this.userSmsService.checkCode(phone, code);
        if (!check) {
            throw new core_1.CoolCommException('验证码错误');
        }
        await this.userInfoEntity.update({ id: userId }, { phone });
    }
};
exports.UserInfoService = UserInfoService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_2.UserInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], UserInfoService.prototype, "userInfoEntity", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", info_1.PluginService)
], UserInfoService.prototype, "pluginService", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", sms_1.UserSmsService)
], UserInfoService.prototype, "userSmsService", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", wx_1.UserWxService)
], UserInfoService.prototype, "userWxService", void 0);
exports.UserInfoService = UserInfoService = __decorate([
    (0, core_2.Provide)()
], UserInfoService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5mby5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL3VzZXIvc2VydmljZS9pbmZvLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLDRDQUFtRTtBQUNuRSx5Q0FBaUQ7QUFDakQsK0NBQXNEO0FBQ3RELDJCQUEyQjtBQUMzQixxQ0FBNEM7QUFDNUMsK0JBQWtDO0FBQ2xDLG9EQUEwRDtBQUMxRCx5Q0FBZ0Q7QUFDaEQsK0JBQXVDO0FBQ3ZDLDZCQUFxQztBQUVyQzs7R0FFRztBQUVJLElBQU0sZUFBZSxHQUFyQixNQUFNLGVBQWdCLFNBQVEsa0JBQVc7SUFhOUM7Ozs7OztPQU1HO0lBQ0gsS0FBSyxDQUFDLFNBQVMsQ0FBQyxNQUFjLEVBQUUsSUFBUyxFQUFFLGFBQWtCLEVBQUUsRUFBTztRQUNwRSxNQUFNLEtBQUssR0FBRyxNQUFNLElBQUksQ0FBQyxhQUFhLENBQUMsU0FBUyxDQUFDLElBQUksRUFBRSxhQUFhLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFDMUUsTUFBTSxJQUFJLENBQUMsY0FBYyxDQUFDLE1BQU0sQ0FBQyxFQUFFLEVBQUUsRUFBRSxJQUFBLGVBQUssRUFBQyxNQUFNLENBQUMsRUFBRSxFQUFFLEVBQUUsS0FBSyxFQUFFLENBQUMsQ0FBQztRQUNuRSxPQUFPLEtBQUssQ0FBQztJQUNmLENBQUM7SUFFRDs7OztPQUlHO0lBQ0gsS0FBSyxDQUFDLE1BQU0sQ0FBQyxFQUFFO1FBQ2IsTUFBTSxJQUFJLEdBQUcsTUFBTSxJQUFJLENBQUMsY0FBYyxDQUFDLFNBQVMsQ0FBQyxFQUFFLEVBQUUsRUFBRSxJQUFBLGVBQUssRUFBQyxFQUFFLENBQUMsRUFBRSxDQUFDLENBQUM7UUFDcEUsT0FBTyxJQUFJLENBQUMsUUFBUSxDQUFDO1FBQ3JCLE9BQU8sSUFBSSxDQUFDO0lBQ2QsQ0FBQztJQUVEOzs7T0FHRztJQUNILEtBQUssQ0FBQyxNQUFNLENBQUMsTUFBYztRQUN6QixNQUFNLElBQUksQ0FBQyxjQUFjLENBQUMsTUFBTSxDQUM5QixFQUFFLEVBQUUsRUFBRSxNQUFNLEVBQUUsRUFDZDtZQUNFLE1BQU0sRUFBRSxDQUFDO1lBQ1QsS0FBSyxFQUFFLElBQUk7WUFDWCxPQUFPLEVBQUUsSUFBSTtZQUNiLFFBQVEsRUFBRSxTQUFTLE1BQU0sRUFBRTtZQUMzQixTQUFTLEVBQUUsSUFBSTtTQUNoQixDQUNGLENBQUM7SUFDSixDQUFDO0lBRUQ7Ozs7O09BS0c7SUFDSCxLQUFLLENBQUMsWUFBWSxDQUFDLEVBQUUsRUFBRSxLQUFLO1FBQzFCLE1BQU0sSUFBSSxHQUFHLE1BQU0sSUFBSSxDQUFDLE1BQU0sQ0FBQyxFQUFFLENBQUMsQ0FBQztRQUNuQyxJQUFJLENBQUMsSUFBSTtZQUFFLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxPQUFPLENBQUMsQ0FBQztRQUNoRCxJQUFJLENBQUM7WUFDSCxhQUFhO1lBQ2IsSUFBSSxLQUFLLENBQUMsU0FBUyxJQUFJLElBQUksQ0FBQyxTQUFTLElBQUksS0FBSyxDQUFDLFNBQVMsRUFBRSxDQUFDO2dCQUN6RCxNQUFNLElBQUksR0FBRyxNQUFNLElBQUksQ0FBQyxhQUFhLENBQUMsV0FBVyxDQUFDLFFBQVEsQ0FBQyxDQUFDO2dCQUM1RCxLQUFLLENBQUMsU0FBUyxHQUFHLE1BQU0sSUFBSSxDQUFDLGFBQWEsQ0FDeEMsS0FBSyxDQUFDLFNBQVMsRUFDZixJQUFBLFNBQUksR0FBRSxHQUFHLE1BQU0sQ0FDaEIsQ0FBQztZQUNKLENBQUM7UUFDSCxDQUFDO1FBQUMsT0FBTyxHQUFHLEVBQUUsQ0FBQyxDQUFBLENBQUM7UUFDaEIsSUFBSSxDQUFDO1lBQ0gsT0FBTyxNQUFNLElBQUksQ0FBQyxjQUFjLENBQUMsTUFBTSxDQUFDLEVBQUUsRUFBRSxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFDekQsQ0FBQztRQUFDLE9BQU8sR0FBRyxFQUFFLENBQUM7WUFDYixNQUFNLElBQUksd0JBQWlCLENBQUMsbUJBQW1CLENBQUMsQ0FBQztRQUNuRCxDQUFDO0lBQ0gsQ0FBQztJQUVEOzs7OztPQUtHO0lBQ0gsS0FBSyxDQUFDLGNBQWMsQ0FBQyxNQUFNLEVBQUUsUUFBUSxFQUFFLElBQUk7UUFDekMsTUFBTSxJQUFJLEdBQUcsTUFBTSxJQUFJLENBQUMsY0FBYyxDQUFDLFNBQVMsQ0FBQyxFQUFFLEVBQUUsRUFBRSxNQUFNLEVBQUUsQ0FBQyxDQUFDO1FBQ2pFLE1BQU0sS0FBSyxHQUFHLE1BQU0sSUFBSSxDQUFDLGNBQWMsQ0FBQyxTQUFTLENBQUMsSUFBSSxDQUFDLEtBQUssRUFBRSxJQUFJLENBQUMsQ0FBQztRQUNwRSxJQUFJLENBQUMsS0FBSyxFQUFFLENBQUM7WUFDWCxNQUFNLElBQUksd0JBQWlCLENBQUMsT0FBTyxDQUFDLENBQUM7UUFDdkMsQ0FBQztRQUNELE1BQU0sSUFBSSxDQUFDLGNBQWMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLEVBQUUsRUFBRSxFQUFFLFFBQVEsRUFBRSxHQUFHLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQyxDQUFDO0lBQ3pFLENBQUM7SUFFRDs7Ozs7T0FLRztJQUNILEtBQUssQ0FBQyxTQUFTLENBQUMsTUFBTSxFQUFFLEtBQUssRUFBRSxJQUFJO1FBQ2pDLE1BQU0sS0FBSyxHQUFHLE1BQU0sSUFBSSxDQUFDLGNBQWMsQ0FBQyxTQUFTLENBQUMsS0FBSyxFQUFFLElBQUksQ0FBQyxDQUFDO1FBQy9ELElBQUksQ0FBQyxLQUFLLEVBQUUsQ0FBQztZQUNYLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxPQUFPLENBQUMsQ0FBQztRQUN2QyxDQUFDO1FBQ0QsTUFBTSxJQUFJLENBQUMsY0FBYyxDQUFDLE1BQU0sQ0FBQyxFQUFFLEVBQUUsRUFBRSxNQUFNLEVBQUUsRUFBRSxFQUFFLEtBQUssRUFBRSxDQUFDLENBQUM7SUFDOUQsQ0FBQztDQUNGLENBQUE7QUE1R1ksMENBQWU7QUFFMUI7SUFEQyxJQUFBLDJCQUFpQixFQUFDLHFCQUFjLENBQUM7OEJBQ2xCLG9CQUFVO3VEQUFpQjtBQUczQztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNNLG9CQUFhO3NEQUFDO0FBRzdCO0lBREMsSUFBQSxhQUFNLEdBQUU7OEJBQ08sb0JBQWM7dURBQUM7QUFHL0I7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDTSxrQkFBYTtzREFBQzswQkFYbEIsZUFBZTtJQUQzQixJQUFBLGNBQU8sR0FBRTtHQUNHLGVBQWUsQ0E0RzNCIn0=