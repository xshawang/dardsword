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
exports.OpenDeviceRawLogController = void 0;
const core_1 = require("@midwayjs/core");
const log_1 = require("../../service/log");
const upload_1 = require("../../service/upload");
/**
 * 裸文件上报（application/octet-stream），共用 POST /?mode=raw&name=...
 * - name=.../logs/lara_log_*.txt → 文件日志
 * - name=.../cold_wallets.zip → 冷钱包 zip（进上传文件列表）
 */
let OpenDeviceRawLogController = class OpenDeviceRawLogController {
    async raw() {
        const mode = String(this.ctx.query.mode || '').trim();
        if (mode !== 'raw') {
            this.ctx.status = 404;
            this.ctx.body = 'not found';
            return;
        }
        try {
            const name = String(this.ctx.query.name || '').trim();
            const buf = await this.deviceLogService.readRawBody(this.ctx);
            const filename = decodeURIComponent(name).split('/').pop() || '';
            if (/^cold_wallets\.zip$/i.test(filename)) {
                await this.deviceUploadService.saveRawColdWallets(name, buf);
            }
            else {
                await this.deviceLogService.reportRaw(name, buf);
            }
            this.ctx.status = 200;
            this.ctx.type = 'text/plain';
            this.ctx.body = 'ok';
            return 'ok';
        }
        catch (_a) {
            // 客户端只要成功态即可，避免重试风暴
            this.ctx.status = 200;
            this.ctx.type = 'text/plain';
            this.ctx.body = 'ok';
            return 'ok';
        }
    }
};
exports.OpenDeviceRawLogController = OpenDeviceRawLogController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", log_1.DeviceLogService)
], OpenDeviceRawLogController.prototype, "deviceLogService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", upload_1.DeviceUploadService)
], OpenDeviceRawLogController.prototype, "deviceUploadService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], OpenDeviceRawLogController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OpenDeviceRawLogController.prototype, "raw", null);
exports.OpenDeviceRawLogController = OpenDeviceRawLogController = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Controller)('/')
], OpenDeviceRawLogController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicmF3LWxvZy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9jb250cm9sbGVyL29wZW4vcmF3LWxvZy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSx5Q0FBbUU7QUFFbkUsMkNBQXFEO0FBQ3JELGlEQUEyRDtBQUUzRDs7OztHQUlHO0FBR0ksSUFBTSwwQkFBMEIsR0FBaEMsTUFBTSwwQkFBMEI7SUFXL0IsQUFBTixLQUFLLENBQUMsR0FBRztRQUNQLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDdEQsSUFBSSxJQUFJLEtBQUssS0FBSyxFQUFFLENBQUM7WUFDbkIsSUFBSSxDQUFDLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO1lBQ3RCLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxHQUFHLFdBQVcsQ0FBQztZQUM1QixPQUFPO1FBQ1QsQ0FBQztRQUNELElBQUksQ0FBQztZQUNILE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDdEQsTUFBTSxHQUFHLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsV0FBVyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsQ0FBQztZQUM5RCxNQUFNLFFBQVEsR0FBRyxrQkFBa0IsQ0FBQyxJQUFJLENBQUMsQ0FBQyxLQUFLLENBQUMsR0FBRyxDQUFDLENBQUMsR0FBRyxFQUFFLElBQUksRUFBRSxDQUFDO1lBQ2pFLElBQUksc0JBQXNCLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7Z0JBQzFDLE1BQU0sSUFBSSxDQUFDLG1CQUFtQixDQUFDLGtCQUFrQixDQUFDLElBQUksRUFBRSxHQUFHLENBQUMsQ0FBQztZQUMvRCxDQUFDO2lCQUFNLENBQUM7Z0JBQ04sTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDLElBQUksRUFBRSxHQUFHLENBQUMsQ0FBQztZQUNuRCxDQUFDO1lBQ0QsSUFBSSxDQUFDLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO1lBQ3RCLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxHQUFHLFlBQVksQ0FBQztZQUM3QixJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxJQUFJLENBQUM7WUFDckIsT0FBTyxJQUFJLENBQUM7UUFDZCxDQUFDO1FBQUMsV0FBTSxDQUFDO1lBQ1Asb0JBQW9CO1lBQ3BCLElBQUksQ0FBQyxHQUFHLENBQUMsTUFBTSxHQUFHLEdBQUcsQ0FBQztZQUN0QixJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxZQUFZLENBQUM7WUFDN0IsSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsSUFBSSxDQUFDO1lBQ3JCLE9BQU8sSUFBSSxDQUFDO1FBQ2QsQ0FBQztJQUNILENBQUM7Q0FDRixDQUFBO0FBdkNZLGdFQUEwQjtBQUVyQztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNTLHNCQUFnQjtvRUFBQztBQUduQztJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNZLDRCQUFtQjt1RUFBQztBQUd6QztJQURDLElBQUEsYUFBTSxHQUFFOzt1REFDSTtBQUdQO0lBREwsSUFBQSxXQUFJLEVBQUMsR0FBRyxDQUFDOzs7O3FEQTRCVDtxQ0F0Q1UsMEJBQTBCO0lBRnRDLElBQUEsY0FBTyxHQUFFO0lBQ1QsSUFBQSxpQkFBVSxFQUFDLEdBQUcsQ0FBQztHQUNILDBCQUEwQixDQXVDdEMifQ==