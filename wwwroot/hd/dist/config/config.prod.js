"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const entities_1 = require("../entities");
const tenant_1 = require("../modules/base/db/tenant");
/**
 * 本地开发 npm run prod 读取的配置文件
 */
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
                synchronize: false,
                // 打印日志
                logging: false,
                // 字符集
                charset: 'utf8mb4',
                // 是否开启缓存
                cache: true,
                // 实体路径
                entities: entities_1.entities,
                // 订阅者
                subscribers: [tenant_1.TenantSubscriber],
            },
        },
    },
    cool: {
        // 实体与路径，跟生成代码、前端请求、swagger文档相关 注意：线上不建议开启，以免暴露敏感信息
        eps: false,
        // 是否自动导入模块数据库
        initDB: false,
        // 判断是否初始化的方式
        initJudge: 'db',
        // 是否自动导入模块菜单
        initMenu: false,
    },
};
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlnLnByb2QuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi9zcmMvY29uZmlnL2NvbmZpZy5wcm9kLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7O0FBRUEsMENBQXVDO0FBQ3ZDLHNEQUE2RDtBQUU3RDs7R0FFRztBQUNILGtCQUFlO0lBQ2IsT0FBTyxFQUFFO1FBQ1AsVUFBVSxFQUFFO1lBQ1YsT0FBTyxFQUFFO2dCQUNQLElBQUksRUFBRSxPQUFPO2dCQUNiLElBQUksRUFBRSxXQUFXO2dCQUNqQixJQUFJLEVBQUUsSUFBSTtnQkFDVixRQUFRLEVBQUUsV0FBVztnQkFDckIsUUFBUSxFQUFFLFdBQVc7Z0JBQ3JCLFFBQVEsRUFBRSxXQUFXO2dCQUNyQixnQ0FBZ0M7Z0JBQ2hDLFdBQVcsRUFBRSxLQUFLO2dCQUNsQixPQUFPO2dCQUNQLE9BQU8sRUFBRSxLQUFLO2dCQUNkLE1BQU07Z0JBQ04sT0FBTyxFQUFFLFNBQVM7Z0JBQ2xCLFNBQVM7Z0JBQ1QsS0FBSyxFQUFFLElBQUk7Z0JBQ1gsT0FBTztnQkFDUCxRQUFRLEVBQVIsbUJBQVE7Z0JBQ1IsTUFBTTtnQkFDTixXQUFXLEVBQUUsQ0FBQyx5QkFBZ0IsQ0FBQzthQUNoQztTQUNGO0tBQ0Y7SUFDRCxJQUFJLEVBQUU7UUFDSixtREFBbUQ7UUFDbkQsR0FBRyxFQUFFLEtBQUs7UUFDVixjQUFjO1FBQ2QsTUFBTSxFQUFFLEtBQUs7UUFDYixhQUFhO1FBQ2IsU0FBUyxFQUFFLElBQUk7UUFDZixhQUFhO1FBQ2IsUUFBUSxFQUFFLEtBQUs7S0FDRjtDQUNBLENBQUMifQ==