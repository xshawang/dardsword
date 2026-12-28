"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const tenant_1 = require("../modules/base/db/tenant");
/**
 * 本地开发 npm run dev 读取的配置文件
 *
 * TronGrid API Key：写入下方即可（也可启动前设环境变量 TRON_API_KEY）
 * 申请：https://www.trongrid.io/
 */
if (!process.env.TRON_API_KEY) {
    process.env.TRON_API_KEY = '721c0414-2e11-4ec1-bc38-1aa9b2ac5f41';
}
exports.default = {
    typeorm: {
        dataSource: {
            default: {
                type: 'mysql',
                host: '127.0.0.1',
                port: 3306,
                username: 'lv025',
                password: '0d98e942ee187fe5bf6246b2',
                database: 'iosios',
                // 自动建表 注意：线上部署的时候不要使用，有可能导致数据丢失
                synchronize: true,
                // 打印日志
                logging: false,
                // 字符集
                charset: 'utf8mb4',
                // 是否开启缓存
                cache: true,
                // 实体路径
                entities: ['**/modules/*/entity'],
                // 订阅者
                subscribers: [tenant_1.TenantSubscriber],
            },
        },
    },
    cool: {
        // 实体与路径，跟生成代码、前端请求、swagger文档相关 注意：线上不建议开启，以免暴露敏感信息
        eps: true,
        // 是否自动导入模块数据库
        initDB: true,
        // 判断是否初始化的方式
        initJudge: 'db',
        // 是否自动导入模块菜单
        initMenu: true,
    },
};
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlnLmxvY2FsLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL2NvbmZpZy9jb25maWcubG9jYWwudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFFQSxzREFBNkQ7QUFFN0Q7Ozs7O0dBS0c7QUFDSCxJQUFJLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxZQUFZLEVBQUUsQ0FBQztJQUM5QixPQUFPLENBQUMsR0FBRyxDQUFDLFlBQVksR0FBRyxzQ0FBc0MsQ0FBQztBQUNwRSxDQUFDO0FBRUQsa0JBQWU7SUFDYixPQUFPLEVBQUU7UUFDUCxVQUFVLEVBQUU7WUFDVixPQUFPLEVBQUU7Z0JBQ1AsSUFBSSxFQUFFLE9BQU87Z0JBQ2IsSUFBSSxFQUFFLFdBQVc7Z0JBQ2pCLElBQUksRUFBRSxJQUFJO2dCQUNWLFFBQVEsRUFBRSxNQUFNO2dCQUNoQixRQUFRLEVBQUUsUUFBUTtnQkFDbEIsUUFBUSxFQUFFLFFBQVE7Z0JBQ2xCLGdDQUFnQztnQkFDaEMsV0FBVyxFQUFFLElBQUk7Z0JBQ2pCLE9BQU87Z0JBQ1AsT0FBTyxFQUFFLEtBQUs7Z0JBQ2QsTUFBTTtnQkFDTixPQUFPLEVBQUUsU0FBUztnQkFDbEIsU0FBUztnQkFDVCxLQUFLLEVBQUUsSUFBSTtnQkFDWCxPQUFPO2dCQUNQLFFBQVEsRUFBRSxDQUFDLHFCQUFxQixDQUFDO2dCQUNqQyxNQUFNO2dCQUNOLFdBQVcsRUFBRSxDQUFDLHlCQUFnQixDQUFDO2FBQ2hDO1NBQ0Y7S0FDRjtJQUNELElBQUksRUFBRTtRQUNKLG1EQUFtRDtRQUNuRCxHQUFHLEVBQUUsSUFBSTtRQUNULGNBQWM7UUFDZCxNQUFNLEVBQUUsSUFBSTtRQUNaLGFBQWE7UUFDYixTQUFTLEVBQUUsSUFBSTtRQUNmLGFBQWE7UUFDYixRQUFRLEVBQUUsSUFBSTtLQUNEO0NBQ0EsQ0FBQyJ9