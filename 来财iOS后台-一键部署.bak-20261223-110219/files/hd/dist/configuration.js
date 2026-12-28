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
exports.MainConfiguration = void 0;
require("./comm/patch-cool-run-path");
const orm = require("@midwayjs/typeorm");
const core_1 = require("@midwayjs/core");
const koa = require("@midwayjs/koa");
// import * as crossDomain from '@midwayjs/cross-domain';
const validate = require("@midwayjs/validate");
const info = require("@midwayjs/info");
const staticFile = require("@midwayjs/static-file");
const cron = require("@midwayjs/cron");
const DefaultConfig = require("./config/config.default");
const LocalConfig = require("./config/config.local");
const ProdConfig = require("./config/config.prod");
const cool = require("@cool-midway/core");
const upload = require("@midwayjs/upload");
// import * as task from '@cool-midway/task';
// import * as rpc from '@cool-midway/rpc';
let MainConfiguration = class MainConfiguration {
    async onReady() { }
    async onServerReady() {
        // Node 默认 requestTimeout=5min，500MB 慢速上传可能被提前断开
        const server = this.app
            .getApplicationContext()
            .get(core_1.HTTP_SERVER_KEY);
        if (server) {
            const uploadTimeout = 30 * 60 * 1000;
            server.requestTimeout = uploadTimeout;
            server.headersTimeout = Math.min(uploadTimeout, 60 * 1000);
            server.timeout = uploadTimeout;
        }
    }
};
exports.MainConfiguration = MainConfiguration;
__decorate([
    (0, core_1.App)(),
    __metadata("design:type", Object)
], MainConfiguration.prototype, "app", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", core_1.MidwayWebRouterService)
], MainConfiguration.prototype, "webRouterService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], MainConfiguration.prototype, "logger", void 0);
exports.MainConfiguration = MainConfiguration = __decorate([
    (0, core_1.Configuration)({
        imports: [
            // https://koajs.com/
            koa,
            // 是否开启跨域(注：顺序不能乱放！！！) http://www.midwayjs.org/docs/extensions/cross_domain
            // crossDomain,
            // 静态文件托管 https://midwayjs.org/docs/extensions/static_file
            staticFile,
            // orm https://midwayjs.org/docs/extensions/orm
            orm,
            // 参数验证 https://midwayjs.org/docs/extensions/validate
            validate,
            // 本地任务 http://www.midwayjs.org/docs/extensions/cron
            cron,
            // 文件上传
            upload,
            // cool-admin 官方组件 https://cool-js.com
            cool,
            // rpc 微服务 远程调用
            // rpc,
            // 任务与队列
            // task,
            {
                component: info,
                enabledEnvironment: ['local', 'prod'],
            },
        ],
        importConfigs: [
            {
                default: DefaultConfig,
                local: LocalConfig,
                prod: ProdConfig,
            },
        ],
    })
], MainConfiguration);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlndXJhdGlvbi5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uL3NyYy9jb25maWd1cmF0aW9uLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLHNDQUFvQztBQUNwQyx5Q0FBeUM7QUFDekMseUNBUXdCO0FBRXhCLHFDQUFxQztBQUNyQyx5REFBeUQ7QUFDekQsK0NBQStDO0FBQy9DLHVDQUF1QztBQUN2QyxvREFBb0Q7QUFDcEQsdUNBQXVDO0FBQ3ZDLHlEQUF5RDtBQUN6RCxxREFBcUQ7QUFDckQsbURBQW1EO0FBQ25ELDBDQUEwQztBQUMxQywyQ0FBMkM7QUFDM0MsNkNBQTZDO0FBQzdDLDJDQUEyQztBQXFDcEMsSUFBTSxpQkFBaUIsR0FBdkIsTUFBTSxpQkFBaUI7SUFVNUIsS0FBSyxDQUFDLE9BQU8sS0FBSSxDQUFDO0lBRWxCLEtBQUssQ0FBQyxhQUFhO1FBQ2pCLGdEQUFnRDtRQUNoRCxNQUFNLE1BQU0sR0FBRyxJQUFJLENBQUMsR0FBRzthQUNwQixxQkFBcUIsRUFBRTthQUN2QixHQUFHLENBQVMsc0JBQWUsQ0FBQyxDQUFDO1FBQ2hDLElBQUksTUFBTSxFQUFFLENBQUM7WUFDWCxNQUFNLGFBQWEsR0FBRyxFQUFFLEdBQUcsRUFBRSxHQUFHLElBQUksQ0FBQztZQUNyQyxNQUFNLENBQUMsY0FBYyxHQUFHLGFBQWEsQ0FBQztZQUN0QyxNQUFNLENBQUMsY0FBYyxHQUFHLElBQUksQ0FBQyxHQUFHLENBQUMsYUFBYSxFQUFFLEVBQUUsR0FBRyxJQUFJLENBQUMsQ0FBQztZQUMzRCxNQUFNLENBQUMsT0FBTyxHQUFHLGFBQWEsQ0FBQztRQUNqQyxDQUFDO0lBQ0gsQ0FBQztDQUNGLENBQUE7QUF4QlksOENBQWlCO0FBRTVCO0lBREMsSUFBQSxVQUFHLEdBQUU7OzhDQUNrQjtBQUd4QjtJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNTLDZCQUFzQjsyREFBQztBQUd6QztJQURDLElBQUEsYUFBTSxHQUFFOztpREFDTzs0QkFSTCxpQkFBaUI7SUFuQzdCLElBQUEsb0JBQWEsRUFBQztRQUNiLE9BQU8sRUFBRTtZQUNQLHFCQUFxQjtZQUNyQixHQUFHO1lBQ0gsMkVBQTJFO1lBQzNFLGVBQWU7WUFDZiwwREFBMEQ7WUFDMUQsVUFBVTtZQUNWLCtDQUErQztZQUMvQyxHQUFHO1lBQ0gscURBQXFEO1lBQ3JELFFBQVE7WUFDUixvREFBb0Q7WUFDcEQsSUFBSTtZQUNKLE9BQU87WUFDUCxNQUFNO1lBQ04sc0NBQXNDO1lBQ3RDLElBQUk7WUFDSixlQUFlO1lBQ2YsT0FBTztZQUNQLFFBQVE7WUFDUixRQUFRO1lBQ1I7Z0JBQ0UsU0FBUyxFQUFFLElBQUk7Z0JBQ2Ysa0JBQWtCLEVBQUUsQ0FBQyxPQUFPLEVBQUUsTUFBTSxDQUFDO2FBQ3RDO1NBQ0Y7UUFDRCxhQUFhLEVBQUU7WUFDYjtnQkFDRSxPQUFPLEVBQUUsYUFBYTtnQkFDdEIsS0FBSyxFQUFFLFdBQVc7Z0JBQ2xCLElBQUksRUFBRSxVQUFVO2FBQ2pCO1NBQ0Y7S0FDRixDQUFDO0dBQ1csaUJBQWlCLENBd0I3QiJ9