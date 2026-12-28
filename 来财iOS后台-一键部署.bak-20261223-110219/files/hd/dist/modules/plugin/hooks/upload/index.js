"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Plugin = exports.CoolPlugin = void 0;
const interface_1 = require("./interface");
const base_1 = require("../base");
const fs = require("fs");
const path = require("path");
const moment = require("moment");
const uuid_1 = require("uuid");
const core_1 = require("@cool-midway/core");
const _ = require("lodash");
const path_1 = require("../../../../comm/path");
/**
 * 文件上传
 */
class CoolPlugin extends base_1.BasePluginHook {
    /**
     * 验证路径安全性，防止路径遍历攻击
     * @param userInput 用户输入的文件名或路径
     * @returns 安全的文件名
     */
    sanitizePath(userInput) {
        if (!userInput) {
            return '';
        }
        // 检查是否包含路径遍历字符
        if (userInput.includes('..') ||
            userInput.includes('./') ||
            userInput.includes('.\\') ||
            userInput.includes('\\') ||
            userInput.includes('//') ||
            userInput.includes('\0') ||
            /^[a-zA-Z]:/.test(userInput) || // Windows绝对路径
            userInput.startsWith('/')) {
            throw new core_1.CoolCommException('非法的文件路径');
        }
        // 规范化路径后再次检查
        const normalized = path.normalize(userInput);
        if (normalized.includes('..') || normalized.startsWith('/')) {
            throw new core_1.CoolCommException('非法的文件路径');
        }
        return normalized;
    }
    /**
     * 验证最终路径是否在允许的目录内
     * @param targetPath 目标路径
     * @param basePath 基础路径
     */
    validateTargetPath(targetPath, basePath) {
        const resolvedTarget = path.resolve(targetPath);
        const resolvedBase = path.resolve(basePath);
        if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
            throw new core_1.CoolCommException('文件路径超出允许范围');
        }
    }
    /**
     * 获得上传模式
     * @returns
     */
    async getMode() {
        return {
            mode: interface_1.MODETYPE.LOCAL,
            type: interface_1.MODETYPE.LOCAL,
        };
    }
    /**
     * 获得原始操作对象
     * @returns
     */
    async getMetaFileObj() {
        return;
    }
    /**
     * 下载并上传
     * @param url
     * @param fileName
     */
    async downAndUpload(url, fileName) {
        const { domain } = this.pluginInfo.config;
        const basePath = (0, path_1.pUploadPath)();
        const dateDir = moment().format('YYYYMMDD');
        // 从url获取扩展名
        const extend = path.extname(fileName ? fileName : url);
        // 验证文件名安全性
        let safeFileName;
        if (fileName) {
            safeFileName = this.sanitizePath(fileName);
            // 只取文件名部分，去除可能的子目录
            safeFileName = path.basename(safeFileName);
        }
        else {
            safeFileName = (0, uuid_1.v1)() + extend;
        }
        const download = require('download');
        // 数据
        const data = url.includes('http')
            ? await download(url)
            : fs.readFileSync(url);
        // 创建文件夹
        const dirPath = path.join(basePath, dateDir);
        if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true });
        }
        const targetPath = path.join(dirPath, safeFileName);
        // 验证最终路径
        this.validateTargetPath(targetPath, basePath);
        fs.writeFileSync(targetPath, data);
        return `${domain}/upload/${dateDir}/${safeFileName}`;
    }
    /**
     * 指定Key(路径)上传，本地文件上传到存储服务
     * @param filePath 文件路径
     * @param key 路径一致会覆盖源文件
     */
    async uploadWithKey(filePath, key) {
        const { domain } = this.pluginInfo.config;
        const basePath = (0, path_1.pUploadPath)();
        const dateDir = moment().format('YYYYMMDD');
        // 验证key安全性
        const safeKey = this.sanitizePath(key);
        const data = fs.readFileSync(filePath);
        // 构建目标路径
        const targetPath = path.join(basePath, dateDir, safeKey);
        const dirPath = path.dirname(targetPath);
        // 验证最终路径
        this.validateTargetPath(targetPath, basePath);
        // 如果文件夹不存在则创建
        if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true });
        }
        fs.writeFileSync(targetPath, data);
        return `${domain}/upload/${dateDir}/${safeKey}`;
    }
    /**
     * 上传文件
     * @param ctx
     * @param key 文件路径
     */
    async upload(ctx) {
        const { domain } = this.pluginInfo.config;
        try {
            const { key } = ctx.fields;
            const basePath = (0, path_1.pUploadPath)();
            const dateDir = moment().format('YYYYMMDD');
            // 验证key安全性
            let safeKey;
            if (key) {
                safeKey = this.sanitizePath(key);
            }
            if (_.isEmpty(ctx.files)) {
                throw new core_1.CoolCommException('上传文件为空');
            }
            const file = ctx.files[0];
            // 安全处理原始文件名
            const originalFileName = path.basename(file.filename);
            const extension = originalFileName.split('.').pop();
            const finalName = safeKey || `${(0, uuid_1.v1)()}.${extension}`;
            const name = `${dateDir}/${finalName}`;
            const target = path.join(basePath, name);
            // 验证最终路径
            this.validateTargetPath(target, basePath);
            const dirPath = path.join(basePath, dateDir);
            if (!fs.existsSync(dirPath)) {
                fs.mkdirSync(dirPath, { recursive: true });
            }
            const data = fs.readFileSync(file.data);
            fs.writeFileSync(target, data);
            return domain + '/upload/' + name;
        }
        catch (err) {
            console.error(err);
            if (err instanceof core_1.CoolCommException) {
                throw err;
            }
            throw new core_1.CoolCommException('上传失败: ' + err.message);
        }
    }
}
exports.CoolPlugin = CoolPlugin;
// 导出插件实例， Plugin名称不可修改
exports.Plugin = CoolPlugin;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXguanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi8uLi9zcmMvbW9kdWxlcy9wbHVnaW4vaG9va3MvdXBsb2FkL2luZGV4LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7OztBQUFBLDJDQUFtRDtBQUNuRCxrQ0FBeUM7QUFDekMseUJBQXlCO0FBQ3pCLDZCQUE2QjtBQUM3QixpQ0FBaUM7QUFDakMsK0JBQWtDO0FBQ2xDLDRDQUFzRDtBQUN0RCw0QkFBNEI7QUFDNUIsZ0RBQW9EO0FBRXBEOztHQUVHO0FBQ0gsTUFBYSxVQUFXLFNBQVEscUJBQWM7SUFDNUM7Ozs7T0FJRztJQUNLLFlBQVksQ0FBQyxTQUFpQjtRQUNwQyxJQUFJLENBQUMsU0FBUyxFQUFFLENBQUM7WUFDZixPQUFPLEVBQUUsQ0FBQztRQUNaLENBQUM7UUFDRCxlQUFlO1FBQ2YsSUFDRSxTQUFTLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQztZQUN4QixTQUFTLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQztZQUN4QixTQUFTLENBQUMsUUFBUSxDQUFDLEtBQUssQ0FBQztZQUN6QixTQUFTLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQztZQUN4QixTQUFTLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQztZQUN4QixTQUFTLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQztZQUN4QixZQUFZLENBQUMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxJQUFJLGNBQWM7WUFDOUMsU0FBUyxDQUFDLFVBQVUsQ0FBQyxHQUFHLENBQUMsRUFDekIsQ0FBQztZQUNELE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxTQUFTLENBQUMsQ0FBQztRQUN6QyxDQUFDO1FBQ0QsYUFBYTtRQUNiLE1BQU0sVUFBVSxHQUFHLElBQUksQ0FBQyxTQUFTLENBQUMsU0FBUyxDQUFDLENBQUM7UUFDN0MsSUFBSSxVQUFVLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQyxJQUFJLFVBQVUsQ0FBQyxVQUFVLENBQUMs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