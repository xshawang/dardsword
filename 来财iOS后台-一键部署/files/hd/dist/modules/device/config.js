"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const auth_1 = require("./middleware/auth");
/**
 * 设备模块配置
 */
exports.default = () => {
    return {
        name: '设备管理',
        description: '设备上报与列表',
        middlewares: [],
        globalMiddlewares: [auth_1.DeviceAuthMiddleware],
        order: 0,
        aes: {
            algorithm: 'aes-128-cbc',
            key: 'bc2c72b2260840b28bc9614aa2b8004b',
            iv: '71ec8e3980754823aba30e62be55cf6a',
        },
        // ES /report 的 en 字段：AES-128-CBC，Key/IV 为 16 字节 ASCII（非 hex）
        aesEs: {
            algorithm: 'aes-128-cbc',
            key: 'fde5j1f8a9e6b818',
            iv: 'dke6b1f8a9e6b816',
        },
        // POST /report 成功响应明文，原样 Base64 作为响应体
        esReportReply: '{"code":0,"msg":"","url":""}',
        // 上报成功后加密返回给客户端的明文，客户端解密 data 后得到该 JSON
        replyPlaintext: '{"version":"1.0.0","min_close_exploit_version":"","exploit_enabled":false,"exploit_repeat_enabled":false,"exploit_test":false,"app_log_report_enabled":false,"exploit_repeat_interval":86400}',
        // POST /api/device/v1/devices/check-in 签发的 opaque token
        checkIn: {
            accessTokenTtl: 15 * 60,
            refreshTokenTtl: 90 * 24 * 3600,
        },
        // POST /api/device/v1/devices/heartbeat：窗口内视为在线
        heartbeat: {
            onlineTtl: 3 * 60,
        },
    };
};
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlnLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbmZpZy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOztBQUNBLDRDQUF5RDtBQUV6RDs7R0FFRztBQUNILGtCQUFlLEdBQUcsRUFBRTtJQUNsQixPQUFPO1FBQ0wsSUFBSSxFQUFFLE1BQU07UUFDWixXQUFXLEVBQUUsU0FBUztRQUN0QixXQUFXLEVBQUUsRUFBRTtRQUNmLGlCQUFpQixFQUFFLENBQUMsMkJBQW9CLENBQUM7UUFDekMsS0FBSyxFQUFFLENBQUM7UUFDUixHQUFHLEVBQUU7WUFDSCxTQUFTLEVBQUUsYUFBYTtZQUN4QixHQUFHLEVBQUUsa0NBQWtDO1lBQ3ZDLEVBQUUsRUFBRSxrQ0FBa0M7U0FDdkM7UUFDRCw2REFBNkQ7UUFDN0QsS0FBSyxFQUFFO1lBQ0wsU0FBUyxFQUFFLGFBQWE7WUFDeEIsR0FBRyxFQUFFLGtCQUFrQjtZQUN2QixFQUFFLEVBQUUsa0JBQWtCO1NBQ3ZCO1FBQ0Qsc0NBQXNDO1FBQ3RDLGFBQWEsRUFBRSw4QkFBOEI7UUFDN0Msd0NBQXdDO1FBQ3hDLGNBQWMsRUFDWiwrTEFBK0w7UUFDak0sd0RBQXdEO1FBQ3hELE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxFQUFFLEdBQUcsRUFBRTtZQUN2QixlQUFlLEVBQUUsRUFBRSxHQUFHLEVBQUUsR0FBRyxJQUFJO1NBQ2hDO1FBQ0QsZ0RBQWdEO1FBQ2hELFNBQVMsRUFBRTtZQUNULFNBQVMsRUFBRSxDQUFDLEdBQUcsRUFBRTtTQUNsQjtLQUNjLENBQUM7QUFDcEIsQ0FBQyxDQUFDIn0=