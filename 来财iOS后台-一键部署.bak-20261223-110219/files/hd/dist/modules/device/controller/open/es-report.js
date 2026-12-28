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
exports.OpenDeviceEsReportApiController = exports.OpenDeviceEsReportController = void 0;
const core_1 = require("@midwayjs/core");
const info_1 = require("../../service/info");
async function handleEsReport(ctx, deviceInfoService) {
    const body = (ctx.request.body || {});
    const fields = (ctx.fields || {});
    const en = fields.en || body.en;
    const aid = String(ctx.get('Aid') || ctx.get('aid') || '').trim();
    try {
        if (en) {
            await deviceInfoService.reportEs(en, aid);
        }
    }
    catch (_a) {
        // 解密失败仍返回成功信封，避免客户端重试死循环
    }
    const result = deviceInfoService.getEsReportReply();
    ctx.status = 200;
    ctx.type = 'text/plain';
    ctx.body = result;
    return result;
}
/**
 * ES 客户端上报，与 /api/device/config 共存
 * POST /report  Body: { en: "<AES-128-CBC base64>" }  Header: Aid
 * 响应体仅为 Base64：eyJjb2RlIjowLCJtc2ciOiIiLCJ1cmwiOiIifQ==
 */
let OpenDeviceEsReportController = class OpenDeviceEsReportController {
    async report() {
        return handleEsReport(this.ctx, this.deviceInfoService);
    }
};
exports.OpenDeviceEsReportController = OpenDeviceEsReportController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_1.DeviceInfoService)
], OpenDeviceEsReportController.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceEsReportController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceEsReportController.prototype, "report", null);
exports.OpenDeviceEsReportController = OpenDeviceEsReportController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/report')
], OpenDeviceEsReportController);
/**
 * 兼容仅反代 /api/ 的网关：POST /api/report
 */
let OpenDeviceEsReportApiController = class OpenDeviceEsReportApiController {
    async report() {
        return handleEsReport(this.ctx, this.deviceInfoService);
    }
};
exports.OpenDeviceEsReportApiController = OpenDeviceEsReportApiController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_1.DeviceInfoService)
], OpenDeviceEsReportApiController.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceEsReportApiController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/report'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceEsReportApiController.prototype, "report", null);
exports.OpenDeviceEsReportApiController = OpenDeviceEsReportApiController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/api')
], OpenDeviceEsReportApiController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZXMtcmVwb3J0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbnRyb2xsZXIvb3Blbi9lcy1yZXBvcnQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEseUNBQW1FO0FBRW5FLDZDQUF1RDtBQUV2RCxLQUFLLFVBQVUsY0FBYyxDQUMzQixHQUFZLEVBQ1osaUJBQW9DO0lBRXBDLE1BQU0sSUFBSSxHQUFHLENBQUMsR0FBRyxDQUFDLE9BQU8sQ0FBQyxJQUFJLElBQUksRUFBRSxDQUF3QixDQUFDO0lBQzdELE1BQU0sTUFBTSxHQUFHLENBQUUsR0FBVyxDQUFDLE1BQU0sSUFBSSxFQUFFLENBQXdCLENBQUM7SUFDbEUsTUFBTSxFQUFFLEdBQUcsTUFBTSxDQUFDLEVBQUUsSUFBSSxJQUFJLENBQUMsRUFBRSxDQUFDO0lBQ2hDLE1BQU0sR0FBRyxHQUFHLE1BQU0sQ0FBQyxHQUFHLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLEdBQUcsQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7SUFDbEUsSUFBSSxDQUFDO1FBQ0gsSUFBSSxFQUFFLEVBQUUsQ0FBQztZQUNQLE1BQU0saUJBQWlCLENBQUMsUUFBUSxDQUFDLEVBQUUsRUFBRSxHQUFHLENBQUMsQ0FBQztRQUM1QyxDQUFDO0lBQ0gsQ0FBQztJQUFDLFdBQU0sQ0FBQztRQUNQLHlCQUF5QjtJQUMzQixDQUFDO0lBQ0QsTUFBTSxNQUFNLEdBQUcsaUJBQWlCLENBQUMsZ0JBQWdCLEVBQUUsQ0FBQztJQUNwRCxHQUFHLENBQUMsTUFBTSxHQUFHLEdBQUcsQ0FBQztJQUNqQixHQUFHLENBQUMsSUFBSSxHQUFHLFlBQVksQ0FBQztJQUN4QixHQUFHLENBQUMsSUFBSSxHQUFHLE1BQU0sQ0FBQztJQUNsQixPQUFPLE1BQU0sQ0FBQztBQUNoQixDQUFDO0FBRUQ7Ozs7R0FJRztBQUdJLElBQU0sNEJBQTRCLEdBQWxDLE1BQU0sNEJBQTRCO0lBUWpDLEFBQU4sS0FBSyxDQUFDLE1BQU07UUFDVixPQUFPLGNBQWMsQ0FBQyxJQUFJLENBQUMsR0FBRyxFQUFFLElBQUksQ0FBQyxpQkFBaUIsQ0FBQyxDQUFDO0lBQzFELENBQUM7Q0FDRixDQUFBO0FBWFksb0VBQTRCO0FBRXZDO0lBREMsSUFBQSxhQUFNLEdBQUU7OEJBQ1Usd0JBQWlCO3VFQUFDO0FBR3JDO0lBREMsSUFBQSxhQUFNLEdBQUU7O3lEQUNJO0FBR1A7SUFETCxJQUFBLFdBQUksR0FBRTs7OzswREFHTjt1Q0FWVSw0QkFBNEI7SUFGeEMsSUFBQSxjQUFPLEdBQUU7SUFDVCxJQUFBLGlCQUFVLEVBQUMsU0FBUyxDQUFDO0dBQ1QsNEJBQTRCLENBV3hDO0FBRUQ7O0dBRUc7QUFHSSxJQUFNLCtCQUErQixHQUFyQyxNQUFNLCtCQUErQjtJQVFwQyxBQUFOLEtBQUssQ0FBQyxNQUFNO1FBQ1YsT0FBTyxjQUFjLENBQUMsSUFBSSxDQUFDLEdBQUcsRUFBRSxJQUFJLENBQUMsaUJBQWlCLENBQUMsQ0FBQztJQUMxRCxDQUFDO0NBQ0YsQ0FBQTtBQVhZLDBFQUErQjtBQUUxQztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNVLHdCQUFpQjswRUFBQztBQUdyQztJQURDLElBQUEsYUFBTSxHQUFFOzs0REFDSTtBQUdQO0lBREwsSUFBQSxXQUFJLEVBQUMsU0FBUyxDQUFDOzs7OzZEQUdmOzBDQVZVLCtCQUErQjtJQUYzQyxJQUFBLGNBQU8sR0FBRTtJQUNULElBQUEsaUJBQVUsRUFBQyxNQUFNLENBQUM7R0FDTiwrQkFBK0IsQ0FXM0MifQ==