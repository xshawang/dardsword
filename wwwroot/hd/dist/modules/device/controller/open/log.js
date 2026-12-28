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
exports.OpenDeviceLogController = void 0;
const core_1 = require("@midwayjs/core");
const log_1 = require("../../service/log");
/**
 * 设备日志上报，路径固定为 POST /api/log/report
 */
let OpenDeviceLogController = class OpenDeviceLogController {
    async report() {
        const body = (this.ctx.request.body || {});
        const fields = (this.ctx.fields || {});
        const params = fields.params || body.params;
        const appUuid = String(this.ctx.get('X-App-UUID') || '').trim();
        try {
            await this.deviceLogService.report(params, appUuid);
            const result = { code: 0, data: '', message: 'ok' };
            this.ctx.status = 200;
            this.ctx.body = result;
            return result;
        }
        catch (error) {
            const result = {
                code: 1,
                data: '',
                message: (error === null || error === void 0 ? void 0 : error.message) || 'fail',
            };
            this.ctx.status = 200;
            this.ctx.body = result;
            return result;
        }
    }
};
exports.OpenDeviceLogController = OpenDeviceLogController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", log_1.DeviceLogService)
], OpenDeviceLogController.prototype, "deviceLogService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceLogController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/report'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceLogController.prototype, "report", null);
exports.OpenDeviceLogController = OpenDeviceLogController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/api/log')
], OpenDeviceLogController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibG9nLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbnRyb2xsZXIvb3Blbi9sb2cudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEseUNBQW1FO0FBRW5FLDJDQUFxRDtBQUVyRDs7R0FFRztBQUdJLElBQU0sdUJBQXVCLEdBQTdCLE1BQU0sdUJBQXVCO0lBUTVCLEFBQU4sS0FBSyxDQUFDLE1BQU07UUFDVixNQUFNLElBQUksR0FBRyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsT0FBTyxDQUFDLElBQUksSUFBSSxFQUFFLENBQXdCLENBQUM7UUFDbEUsTUFBTSxNQUFNLEdBQUcsQ0FBRSxJQUFJLENBQUMsR0FBVyxDQUFDLE1BQU0sSUFBSSxFQUFFLENBQXdCLENBQUM7UUFDdkUsTUFBTSxNQUFNLEdBQUcsTUFBTSxDQUFDLE1BQU0sSUFBSSxJQUFJLENBQUMsTUFBTSxDQUFDO1FBQzVDLE1BQU0sT0FBTyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEdBQUcsQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUNoRSxJQUFJLENBQUM7WUFDSCxNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxNQUFNLENBQUMsTUFBTSxFQUFFLE9BQU8sQ0FBQyxDQUFDO1lBQ3BELE1BQU0sTUFBTSxHQUFHLEVBQUUsSUFBSSxFQUFFLENBQUMsRUFBRSxJQUFJLEVBQUUsRUFBRSxFQUFFLE9BQU8sRUFBRSxJQUFJLEVBQUUsQ0FBQztZQUNwRCxJQUFJLENBQUMsR0FBRyxDQUFDLE1BQU0sR0FBRyxHQUFHLENBQUM7WUFDdEIsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsTUFBTSxDQUFDO1lBQ3ZCLE9BQU8sTUFBTSxDQUFDO1FBQ2hCLENBQUM7UUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1lBQ2YsTUFBTSxNQUFNLEdBQUc7Z0JBQ2IsSUFBSSxFQUFFLENBQUM7Z0JBQ1AsSUFBSSxFQUFFLEVBQUU7Z0JBQ1IsT0FBTyxFQUFFLENBQUEsS0FBSyxhQUFMLEtBQUssdUJBQUwsS0FBSyxDQUFFLE9BQU8sS0FBSSxNQUFNO2FBQ2xDLENBQUM7WUFDRixJQUFJLENBQUMsR0FBRyxDQUFDLE1BQU0sR0FBRyxHQUFHLENBQUM7WUFDdEIsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsTUFBTSxDQUFDO1lBQ3ZCLE9BQU8sTUFBTSxDQUFDO1FBQ2hCLENBQUM7SUFDSCxDQUFDO0NBQ0YsQ0FBQTtBQTlCWSwwREFBdUI7QUFFbEM7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDUyxzQkFBZ0I7aUVBQUM7QUFHbkM7SUFEQyxJQUFBLGFBQU0sR0FBRTs7b0RBQ0k7QUFHUDtJQURMLElBQUEsV0FBSSxFQUFDLFNBQVMsQ0FBQzs7OztxREFzQmY7a0NBN0JVLHVCQUF1QjtJQUZuQyxJQUFBLGNBQU8sR0FBRTtJQUNULElBQUEsaUJBQVUsRUFBQyxVQUFVLENBQUM7R0FDVix1QkFBdUIsQ0E4Qm5DIn0=