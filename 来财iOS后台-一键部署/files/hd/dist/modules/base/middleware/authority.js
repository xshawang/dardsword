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
exports.BaseAuthorityMiddleware = void 0;
const core_1 = require("@midwayjs/core");
const _ = require("lodash");
const core_2 = require("@cool-midway/core");
const jwt = require("jsonwebtoken");
const core_3 = require("@midwayjs/core");
const cache_manager_1 = require("@midwayjs/cache-manager");
const utils_1 = require("../../../comm/utils");
/**
 * 权限校验
 */
let BaseAuthorityMiddleware = class BaseAuthorityMiddleware {
    constructor() {
        this.ignoreUrls = [];
    }
    async init() {
        this.ignoreUrls =
            this.coolUrlTagData.byKey(core_2.TagTypes.IGNORE_TOKEN, 'admin') || [];
    }
    resolve() {
        return async (ctx, next) => {
            let statusCode = 200;
            let { url } = ctx;
            url = url.replace(this.prefix || '', '').split('?')[0];
            // 兼容前端 /dev 代理未改写时的路径
            if (url.startsWith('/dev/')) {
                url = url.replace(/^\/dev/, '');
            }
            const rawToken = ctx.get('Authorization') || '';
            const token = rawToken.replace(/^Bearer\s+/i, '').trim();
            const adminUrl = '/admin/';
            const ignoreUrls = this.ignoreUrls || [];
            // 路由地址为 admin前缀的 需要权限校验
            if (_.startsWith(url, adminUrl)) {
                if (token) {
                    try {
                        ctx.admin = jwt.verify(token, this.jwtConfig.jwt.secret);
                        if (ctx.admin.isRefresh) {
                            ctx.status = 401;
                            throw new core_2.CoolCommException('登录失效~', ctx.status);
                        }
                    }
                    catch (error) {
                        if (error instanceof core_2.CoolCommException) {
                            throw error;
                        }
                        ctx.admin = undefined;
                    }
                }
                // 使用matchUrl方法来检查URL是否应该被忽略
                const isIgnored = ignoreUrls.some(pattern => this.utils.matchUrl(pattern, url));
                if (isIgnored) {
                    await next();
                    return;
                }
                if (ctx.admin) {
                    const rToken = await this.midwayCache.get(`admin:token:${ctx.admin.userId}`);
                    // 判断密码版本是否正确
                    const passwordV = await this.midwayCache.get(`admin:passwordVersion:${ctx.admin.userId}`);
                    if (passwordV != ctx.admin.passwordVersion) {
                        throw new core_2.CoolCommException('登录失效~', 401);
                    }
                    // 超管拥有所有权限
                    if (ctx.admin.username == 'admin' && !ctx.admin.isRefresh) {
                        if (rToken !== token && this.jwtConfig.jwt.sso) {
                            throw new core_2.CoolCommException('登录失效~', 401);
                        }
                        else {
                            await next();
                            return;
                        }
                    }
                    // 要登录每个人都有权限的接口
                    if (new RegExp(`^${adminUrl}?.*/comm/`).test(url) ||
                        // 字典接口
                        url == '/admin/dict/info/data') {
                        await next();
                        return;
                    }
                    // 如果传的token是refreshToken则校验失败
                    if (ctx.admin.isRefresh) {
                        throw new core_2.CoolCommException('登录失效~', 401);
                    }
                    if (!rToken) {
                        throw new core_2.CoolCommException('登录失效或无权限访问~', 401);
                    }
                    if (rToken !== token && this.jwtConfig.jwt.sso) {
                        statusCode = 401;
                    }
                    else {
                        let perms = await this.midwayCache.get(`admin:perms:${ctx.admin.userId}`);
                        if (!_.isEmpty(perms)) {
                            perms = perms.map(e => {
                                return e.replace(/:/g, '/');
                            });
                            if (!perms.includes(url.split('?')[0].replace('/admin/', ''))) {
                                statusCode = 403;
                            }
                        }
                        else {
                            statusCode = 403;
                        }
                    }
                }
                else {
                    statusCode = 401;
                }
                if (statusCode > 200) {
                    throw new core_2.CoolCommException('登录失效或无权限访问~', statusCode);
                }
            }
            await next();
        };
    }
};
exports.BaseAuthorityMiddleware = BaseAuthorityMiddleware;
__decorate([
    (0, core_1.Config)('koa.globalPrefix'),
    __metadata("design:type", Object)
], BaseAuthorityMiddleware.prototype, "prefix", void 0);
__decorate([
    (0, core_1.Config)('module.base'),
    __metadata("design:type", Object)
], BaseAuthorityMiddleware.prototype, "jwtConfig", void 0);
__decorate([
    (0, core_3.InjectClient)(cache_manager_1.CachingFactory, 'default'),
    __metadata("design:type", Object)
], BaseAuthorityMiddleware.prototype, "midwayCache", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", core_2.CoolUrlTagData)
], BaseAuthorityMiddleware.prototype, "coolUrlTagData", void 0);
__decorate([
    (0, core_1.App)(),
    __metadata("design:type", Object)
], BaseAuthorityMiddleware.prototype, "app", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", utils_1.Utils)
], BaseAuthorityMiddleware.prototype, "utils", void 0);
__decorate([
    (0, core_3.Init)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BaseAuthorityMiddleware.prototype, "init", null);
exports.BaseAuthorityMiddleware = BaseAuthorityMiddleware = __decorate([
    (0, core_1.Middleware)()
], BaseAuthorityMiddleware);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXV0aG9yaXR5LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvYmFzZS9taWRkbGV3YXJlL2F1dGhvcml0eS50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSx5Q0FBaUU7QUFDakUsNEJBQTRCO0FBQzVCLDRDQUFnRjtBQUNoRixvQ0FBb0M7QUFFcEMseUNBS3dCO0FBQ3hCLDJEQUFzRTtBQUN0RSwrQ0FBNEM7QUFFNUM7O0dBRUc7QUFFSSxJQUFNLHVCQUF1QixHQUE3QixNQUFNLHVCQUF1QjtJQUE3QjtRQXFCTCxlQUFVLEdBQWEsRUFBRSxDQUFDO0lBNEc1QixDQUFDO0lBekdPLEFBQU4sS0FBSyxDQUFDLElBQUk7UUFDUixJQUFJLENBQUMsVUFBVTtZQUNiLElBQUksQ0FBQyxjQUFjLENBQUMsS0FBSyxDQUFDLGVBQVEsQ0FBQyxZQUFZLEVBQUUsT0FBTyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQ3BFLENBQUM7SUFFRCxPQUFPO1FBQ0wsT0FBTyxLQUFLLEVBQUUsR0FBWSxFQUFFLElBQWtCLEVBQUUsRUFBRTtZQUNoRCxJQUFJLFVBQVUsR0FBRyxHQUFHLENBQUM7WUFDckIsSUFBSSxFQUFFLEdBQUcsRUFBRSxHQUFHLEdBQUcsQ0FBQztZQUNsQixHQUFHLEdBQUcsR0FBRyxDQUFDLE9BQU8sQ0FBQyxJQUFJLENBQUMsTUFBTSxJQUFJLEVBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQyxLQUFLLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDdkQsc0JBQXNCO1lBQ3RCLElBQUksR0FBRyxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO2dCQUM1QixHQUFHLEdBQUcsR0FBRyxDQUFDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsRUFBRSxDQUFDLENBQUM7WUFDbEMsQ0FBQztZQUNELE1BQU0sUUFBUSxHQUFHLEdBQUcsQ0FBQyxHQUFHLENBQUMsZUFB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