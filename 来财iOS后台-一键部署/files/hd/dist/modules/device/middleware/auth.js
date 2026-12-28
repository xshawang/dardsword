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
exports.DeviceAuthMiddleware = void 0;
const core_1 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const typeorm_2 = require("typeorm");
const info_1 = require("../entity/info");
/**
 * /api/device/v1/* 鉴权：除 check-in 外需 Authorization: Bearer <accessToken>
 */
let DeviceAuthMiddleware = class DeviceAuthMiddleware {
    resolve() {
        return async (ctx, next) => {
            let url = (ctx.path || ctx.url || '').replace(this.prefix || '', '');
            url = url.split('?')[0];
            if (url.startsWith('/dev/')) {
                url = url.replace(/^\/dev/, '');
            }
            if (!url.startsWith('/api/device/v1/')) {
                await next();
                return;
            }
            // check-in 免鉴权
            if (url === '/api/device/v1/devices/check-in' ||
                url.endsWith('/devices/check-in')) {
                await next();
                return;
            }
            const raw = String(ctx.get('Authorization') || '').trim();
            const token = raw.replace(/^Bearer\s+/i, '').trim();
            if (!token) {
                ctx.status = 401;
                ctx.body = { error: 'unauthorized', message: 'missing accessToken' };
                return;
            }
            const device = await this.deviceInfoEntity.findOneBy({
                accessToken: (0, typeorm_2.Equal)(token),
            });
            if (!device) {
                ctx.status = 401;
                ctx.body = { error: 'unauthorized', message: 'invalid accessToken' };
                return;
            }
            const exp = device.accessTokenExpiresAt
                ? Date.parse(device.accessTokenExpiresAt)
                : NaN;
            if (!Number.isFinite(exp) || exp <= Date.now()) {
                ctx.status = 401;
                ctx.body = { error: 'unauthorized', message: 'accessToken expired' };
                return;
            }
            ctx.device = device;
            await next();
        };
    }
};
exports.DeviceAuthMiddleware = DeviceAuthMiddleware;
__decorate([
    (0, core_1.Config)('koa.globalPrefix'),
    __metadata("design:type", Object)
], DeviceAuthMiddleware.prototype, "prefix", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.DeviceInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceAuthMiddleware.prototype, "deviceInfoEntity", void 0);
exports.DeviceAuthMiddleware = DeviceAuthMiddleware = __decorate([
    (0, core_1.Middleware)()
], DeviceAuthMiddleware);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXV0aC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9taWRkbGV3YXJlL2F1dGgudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEseUNBQWlFO0FBRWpFLCtDQUFzRDtBQUN0RCxxQ0FBNEM7QUFDNUMseUNBQWtEO0FBRWxEOztHQUVHO0FBRUksSUFBTSxvQkFBb0IsR0FBMUIsTUFBTSxvQkFBb0I7SUFTL0IsT0FBTztRQUNMLE9BQU8sS0FBSyxFQUFFLEdBQVksRUFBRSxJQUFrQixFQUFFLEVBQUU7WUFDaEQsSUFBSSxHQUFHLEdBQUcsQ0FBQyxHQUFHLENBQUMsSUFBSSxJQUFJLEdBQUcsQ0FBQyxHQUFHLElBQUksRUFBRSxDQUFDLENBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxNQUFNLElBQUksRUFBRSxFQUFFLEVBQUUsQ0FBQyxDQUFDO1lBQ3JFLEdBQUcsR0FBRyxHQUFHLENBQUMsS0FBSyxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO1lBQ3hCLElBQUksR0FBRyxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO2dCQUM1QixHQUFHLEdBQUcsR0FBRyxDQUFDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsRUFBRSxDQUFDLENBQUM7WUFDbEMsQ0FBQztZQUNELElBQUksQ0FBQyxHQUFHLENBQUMsVUFBVSxDQUFDLGlCQUFpQixDQUFDLEVBQUUsQ0FBQztnQkFDdkMsTUFBTSxJQUFJLEVBQUUsQ0FBQztnQkFDYixPQUFPO1lBQ1QsQ0FBQztZQUNELGVBQWU7WUFDZixJQUNFLEdBQUcsS0FBSyxpQ0FBaUM7Z0JBQ3pDLEdBQUcsQ0FBQyxRQUFRLENBQUMsbUJBQW1CLENBQUMsRUFDakMsQ0FBQztnQkFDRCxNQUFNLElBQUksRUFBRSxDQUFDO2dCQUNiLE9BQU87WUFDVCxDQUFDO1lBRUQsTUFBTSxHQUFHLEdBQUcsTUFBTSxDQUFDLEdBQUcsQ0FBQyxHQUFHLENBQUMsZUFBZSxDQUFDLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDMUQsTUFBTSxLQUFLLEdBQUcsR0FBRyxDQUFDLE9BQU8sQ0FBQyxhQUFhLEVBQUUsRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDcEQsSUFBSSxDQUFDLEtBQUssRUFBRSxDQUFDO2dCQUNYLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO2dCQUNqQixHQUFHLENBQUMsSUFBSSxHQUFHLEVBQUUsS0FBSyxFQUFFLGNBQWMsRUFBRSxPQUFPLEVBQUUscUJBQXFCLEVBQUUsQ0FBQztnQkFDckUsT0FBTztZQUNULENBQUM7WUFFRCxNQUFNLE1BQU0sR0FBRyxNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxTQUFTLENBQUM7Z0JBQ25ELFdBQVcsRUFBRSxJQUFBLGVBQUssRUFBQyxLQUFLLENBQUM7YUFDMUIsQ0FBQyxDQUFDO1lBQ0gsSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDO2dCQUNaLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO2dCQUNqQixHQUFHLENBQUMsSUFBSSxHQUFHLEVBQUUsS0FBSyxFQUFFLGNBQWMsRUFBRSxPQUFPLEVBQUUscUJBQXFCLEVBQUUsQ0FBQztnQkFDckUsT0FBTztZQUNULENBQUM7WUFDRCxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsb0JBQW9CO2dCQUNyQyxDQUFDLENBQUMsSUFBSSxDQUFDLEtBQUssQ0FBQyxNQUFNLENBQUMsb0JBQW9CLENBQUM7Z0JBQ3pDLENBQUMsQ0FBQyxHQUFHLENBQUM7WUFDUixJQUFJLENBQUMsTUFBTSxDQUFDLFFBQVEsQ0FBQyxHQUFHLENBQUMsSUFBSSxHQUFHLElBQUksSUFBSSxDQUFDLEdBQUcsRUFBRSxFQUFFLENBQUM7Z0JBQy9DLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO2dCQUNqQixHQUFHLENBQUMsSUFBSSxHQUFHLEVBQUUsS0FBSyxFQUFFLGNBQWMsRUFBRSxPQUFPLEVBQUUscUJBQXFCLEVBQUUsQ0FBQztnQkFDckUsT0FBTztZQUNULENBQUM7WUFFQSxHQUFXLENBQUMsTUFBTSxHQUFHLE1BQU0sQ0FBQztZQUM3QixNQUFNLElBQUksRUFBRSxDQUFDO1FBQ2YsQ0FBQyxDQUFDO0lBQ0osQ0FBQztDQUNGLENBQUE7QUExRFksb0RBQW9CO0FBSS9CO0lBREMsSUFBQSxhQUFNLEVBQUMsa0JBQWtCLENBQUM7O29EQUNwQjtBQUdQO0lBREMsSUFBQSwyQkFBaUIsRUFBQyx1QkFBZ0IsQ0FBQzs4QkFDbEIsb0JBQVU7OERBQW1COytCQVBwQyxvQkFBb0I7SUFEaEMsSUFBQSxpQkFBVSxHQUFFO0dBQ0Esb0JBQW9CLENBMERoQyJ9