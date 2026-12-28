"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@cool-midway/core");
const path = require("path");
const path_1 = require("../comm/path");
const port_1 = require("../comm/port");
// redis缓存
// import { redisStore } from 'cache-manager-ioredis-yet';
exports.default = {
    // 确保每个项目唯一，项目首次启动会自动生成
    keys: '4f9c1d2e-7a63-4b58-9e11-2c3d5a8f6b07',
    logger: { default: { dir: '/www/wwwroot/hd/logs', level: 'info' } },
    koa: {
        port: (0, port_1.availablePort)(8001),
        // 大文件上传（最大 500MB）需要更长套接字超时，默认仅 2 分钟
        serverTimeout: 30 * 60 * 1000,
    },
    // 开启异步上下文管理
    asyncContextManager: {
        enable: true,
    },
    // 静态文件配置
    staticFile: {
        buffer: true,
        dirs: {
            default: {
                prefix: '/',
                dir: path.join(__dirname, '..', '..', 'public'),
            },
            static: {
                prefix: '/upload',
                dir: (0, path_1.pUploadPath)(),
            },
        },
    },
    // 文件上传（含 /api/upload/zip）
    upload: {
        fileSize: '500mb',
        whitelist: null,
    },
    // v1/uploads 为裸 ZIP 流，跳过 bodyParser，避免二进制被误解析
    bodyParser: {
        enableTypes: ['json', 'form', 'text'],
        jsonLimit: '10mb',
        formLimit: '10mb',
        textLimit: '10mb',
        ignore: (ctx) => {
            const p = String(ctx.path || ctx.url || '').split('?')[0];
            return /\/api\/device\/v1\/uploads\/?$/.test(p);
        },
    },
    // 爆破管理 / 机器统计：本地 Recover 服务
    recover: {
        // 机器地址（不含末尾 /），前端爆破发送、轮询、机器统计均读此值
        baseUrl: 'https://www.eecport.com/recover',
        // Recover 接口 X-API-Key
        apiKey: '9f1A6LIylSSg3T_MqSjUeyxM_KBFDQGDoddRGevojHI',
        // 提交任务时的 workers
        workers: '4',
    },
    // 缓存 可切换成其他缓存如：redis http://www.midwayjs.org/docs/extensions/caching
    cacheManager: {
        clients: {
            default: {
                store: core_1.CoolCacheStore,
                options: {
                    path: (0, path_1.pCachePath)(),
                    ttl: 0,
                },
            },
        },
    },
    // cacheManager: {
    //   clients: {
    //     default: {
    //       store: redisStore,
    //       options: {
    //         port: 6379,
    //         host: '127.0.0.1',
    //         password: '',
    //         ttl: 0,
    //         db: 0,
    //       },
    //     },
    //   },
    // },
    cool: {
        // 已经插件化，本地文件上传查看 plugin/config.ts，其他云存储查看对应插件的使用
        file: {},
        // 是否开启多租户
        tenant: {
            // 是否开启多租户
            enable: false,
            // 需要过滤多租户的url, 支持通配符， 如/admin/**/* 表示admin模块下的所有接口都进行多租户过滤
            urls: [],
        },
        // 国际化配置
        i18n: {
            // 是否开启
            enable: false,
            // 语言
            languages: ['zh-cn', 'zh-tw', 'en'],
        },
        // crud配置
        crud: {
            // 插入模式，save不会校验字段(允许传入不存在的字段)，insert会校验字段
            upsert: 'save',
            // 软删除
            softDelete: true,
        },
    },
};
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlnLmRlZmF1bHQuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi9zcmMvY29uZmlnL2NvbmZpZy5kZWZhdWx0LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7O0FBRUEsNENBQW1EO0FBQ25ELDZCQUE2QjtBQUM3Qix1Q0FBdUQ7QUFDdkQsdUNBQTZDO0FBRTdDLFVBQVU7QUFDViwwREFBMEQ7QUFFMUQsa0JBQWU7SUFDYix1QkFBdUI7SUFDdkIsSUFBSSxFQUFFLHNDQUFzQztJQUM1QyxHQUFHLEVBQUU7UUFDSCxJQUFJLEVBQUUsSUFBQSxvQkFBYSxFQUFDLElBQUksQ0FBQztRQUN6QixvQ0FBb0M7UUFDcEMsYUFBYSxFQUFFLEVBQUUsR0FBRyxFQUFFLEdBQUcsSUFBSTtLQUM5QjtJQUNELFlBQVk7SUFDWixtQkFBbUIsRUFBRTtRQUNuQixNQUFNLEVBQUUsSUFBSTtLQUNiO0lBQ0QsU0FBUztJQUNULFVBQVUsRUFBRTtRQUNWLE1BQU0sRUFBRSxJQUFJO1FBQ1osSUFBSSxFQUFFO1lBQ0osT0FBTyxFQUFFO2dCQUNQLE1BQU0sRUFBRSxHQUFHO2dCQUNYLEdBQUcsRUFBRSxJQUFJLENBQUMsSUFBSSxDQUFDLFNBQVMsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQzthQUNoRDtZQUNELE1BQU0sRUFBRTtnQkFDTixNQUFNLEVBQUUsU0FBUztnQkFDakIsR0FBRyxFQUFFLElBQUEsa0JBQVcsR0FBRTthQUNuQjtTQUNGO0tBQ0Y7SUFDRCwwQkFBMEI7SUFDMUIsTUFBTSxFQUFFO1FBQ04sUUFBUSxFQUFFLE9BQU87UUFDakIsU0FBUyxFQUFFLElBQUk7S0FDaEI7SUFDRCw4Q0FBOEM7SUFDOUMsVUFBVSxFQUFFO1FBQ1YsV0FBVyxFQUFFLENBQUMsTUFBTSxFQUFFLE1BQU0sRUFBRSxNQUFNLENBQUM7UUFDckMsU0FBUyxFQUFFLE1BQU07UUFDakIsU0FBUyxFQUFFLE1BQU07UUFDakIsU0FBUyxFQUFFLE1BQU07UUFDakIsTUFBTSxFQUFFLENBQUMsR0FBb0MsRUFBRSxFQUFFO1lBQy9DLE1BQU0sQ0FBQyxHQUFHLE1BQU0sQ0FBQyxHQUFHLENBQUMsSUFBSSxJQUFJLEdBQUcsQ0FBQyxHQUFHLElBQUksRUFBRSxDQUFDLENBQUMsS0FBSyxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO1lBQzFELE9BQU8sZ0NBQWdDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDO1FBQ2xELENBQUM7S0FDRjtJQUNELDRCQUE0QjtJQUM1QixPQUFPLEVBQUU7UUFDUCxrQ0FBa0M7UUFDbEMsT0FBTyxFQUFFLDhCQUE4QjtRQUN2Qyx1QkFBdUI7UUFDdkIsTUFBTSxFQUFFLDZDQUE2QztRQUNyRCxpQkFBaUI7UUFDakIsT0FBTyxFQUFFLElBQUk7S0FDZDtJQUNELHFFQUFxRTtJQUNyRSxZQUFZLEVBQUU7UUFDWixPQUFPLEVBQUU7WUFDUCxPQUFPLEVBQUU7Z0JBQ1AsS0FBSyxFQUFFLHFCQUFjO2dCQUNyQixPQUFPLEVBQUU7b0JBQ1AsSUFBSSxFQUFFLElBQUEsaUJBQVUsR0FBRTtvQkFDbEIsR0FBRyxFQUFFLENBQUM7aUJBQ1A7YUFDRjtTQUNGO0tBQ0Y7SUFDRCxrQkFBa0I7SUFDbEIsZUFBZTtJQUNmLGlCQUFpQjtJQUNqQiwyQkFBMkI7SUFDM0IsbUJBQW1CO0lBQ25CLHNCQUFzQjtJQUN0Qiw2QkFBNkI7SUFDN0Isd0JBQXdCO0lBQ3hCLGtCQUFrQjtJQUNsQixpQkFBaUI7SUFDakIsV0FBVztJQUNYLFNBQVM7SUFDVCxPQUFPO0lBQ1AsS0FBSztJQUNMLElBQUksRUFBRTtRQUNKLGlEQUFpRDtRQUNqRCxJQUFJLEVBQUUsRUFBRTtRQUNSLFVBQVU7UUFDVixNQUFNLEVBQUU7WUFDTixVQUFVO1lBQ1YsTUFBTSxFQUFFLEtBQUs7WUFDYiwyREFBMkQ7WUFDM0QsSUFBSSxFQUFFLEVBQUU7U0FDVDtRQUNELFFBQVE7UUFDUixJQUFJLEVBQUU7WUFDSixPQUFPO1lBQ1AsTUFBTSxFQUFFLEtBQUs7WUFDYixLQUFLO1lBQ0wsU0FBUyxFQUFFLENBQUMsT0FBTyxFQUFFLE9BQU8sRUFBRSxJQUFJLENBQUM7U0FDcEM7UUFDRCxTQUFTO1FBQ1QsSUFBSSxFQUFFO1lBQ0osMENBQTBDO1lBQzFDLE1BQU0sRUFBRSxNQUFNO1lBQ2QsTUFBTTtZQUNOLFVBQVUsRUFBRSxJQUFJO1NBQ2pCO0tBQ1k7Q0FDQSxDQUFDIn0=