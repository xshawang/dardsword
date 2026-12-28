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
exports.PluginCenterService = exports.EVENT_PLUGIN_READY = exports.PLUGIN_CACHE_KEY = void 0;
const core_1 = require("@midwayjs/core");
const fs = require("fs");
const path = require("path");
const info_1 = require("../entity/info");
const typeorm_1 = require("@midwayjs/typeorm");
const typeorm_2 = require("typeorm");
const cache_manager_1 = require("@midwayjs/cache-manager");
const core_2 = require("@cool-midway/core");
const info_2 = require("./info");
exports.PLUGIN_CACHE_KEY = 'plugin:init';
exports.EVENT_PLUGIN_READY = 'EVENT_PLUGIN_READY';
/**
 * 插件中心
 */
let PluginCenterService = class PluginCenterService {
    constructor() {
        // 插件列表
        this.plugins = new Map();
        // 插件配置
        this.pluginInfos = new Map();
    }
    /**
     * 初始化
     * @returns
     */
    async init() {
        this.plugins.clear();
        await this.initHooks();
        await this.initPlugin();
        this.coolEventManager.emit(exports.EVENT_PLUGIN_READY);
    }
    /**
     * 初始化一个
     * @param keyName key名
     */
    async initOne(keyName) {
        await this.initPlugin({
            keyName,
        });
        this.coolEventManager.emit(exports.EVENT_PLUGIN_READY, keyName);
    }
    /**
     * 移除插件
     * @param keyName
     * @param isHook
     */
    async remove(keyName, isHook = false) {
        this.plugins.delete(keyName);
        this.pluginInfos.delete(keyName);
        if (isHook) {
            await this.initHooks();
        }
    }
    /**
     * 注册插件
     * @param key 唯一标识
     * @param cls 类
     * @param pluginInfo 插件信息
     */
    async register(key, cls, pluginInfo) {
        // 单例插件
        if (pluginInfo === null || pluginInfo === void 0 ? void 0 : pluginInfo.singleton) {
            const instance = new cls();
            await instance.init(this.pluginInfos.get(key), null, this.app, {
                cache: this.midwayCache,
                pluginService: this.pluginService,
            });
            this.plugins.set(key, instance);
        }
        else {
            // 普通插件
            this.plugins.set(key, cls);
        }
    }
    /**
     * 初始化钩子
     */
    async initHooks() {
        const candidates = [
            path.join(this.app.getBaseDir(), 'modules', 'plugin', 'hooks'),
            path.join(process.cwd(), 'dist', 'modules', 'plugin', 'hooks'),
            path.join(this.app.getAppDir(), 'dist', 'modules', 'plugin', 'hooks'),
        ];
        const hooksPath = candidates.find(item => fs.existsSync(item));
        if (!hooksPath) {
            return;
        }
        for (const key of fs.readdirSync(hooksPath)) {
            const stat = fs.statSync(path.join(hooksPath, key));
            if (!stat.isDirectory()) {
                continue;
            }
            const { Plugin } = await Promise.resolve(`${path.join(hooksPath, key, 'index')}`).then(s => require(s));
            await this.register(key, Plugin);
            this.pluginInfos.set(key, {
                name: key,
                config: this.app.getConfig('module.plugin.hooks.' + key),
            });
        }
    }
    /**
     * 初始化插件
     * @param condition 插件条件
     */
    async initPlugin(condition) {
        var _a;
        let find = { status: 1 };
        if (condition) {
            find = {
                ...find,
                ...condition,
            };
        }
        const plugins = await this.pluginInfoEntity.find({
            where: find,
            select: [
                'id',
                'name',
                'description',
                'keyName',
                'hook',
                'version',
                'pluginJson',
                'config',
            ],
        });
        for (const plugin of plugins) {
            try {
                const data = await this.pluginService.getData(plugin.keyName);
                if (!((_a = data === null || data === void 0 ? void 0 : data.content) === null || _a === void 0 ? void 0 : _a.data)) {
                    console.error(`[plugin] 跳过并禁用[${plugin.keyName}]：内容为空，请卸载后重新安装`);
                    await this.disableBrokenPlugin(plugin.id, plugin.keyName);
                    continue;
                }
                const instance = await this.getInstance(data.content.data);
                // Plugin 必须是可实例化的类/构造函数
                if (typeof instance !== 'function') {
                    console.error(`[plugin] 跳过并禁用[${plugin.keyName}]：未规范导出 Plugin（需 export const Plugin = YourClass）`);
                    await this.disableBrokenPlugin(plugin.id, plugin.keyName);
                    continue;
                }
                const pluginInfo = {
                    ...plugin.pluginJson,
                    config: this.getConfig(plugin.config),
                };
                if (plugin.hook) {
                    this.pluginInfos.set(plugin.hook, pluginInfo);
                    await this.register(plugin.hook, instance, pluginInfo);
                }
                else {
                    this.pluginInfos.set(plugin.keyName, pluginInfo);
                    await this.register(plugin.keyName, instance, pluginInfo);
                }
            }
            catch (e) {
                console.error(`[plugin] 初始化失败并禁用[${plugin.keyName}]:`, (e === null || e === void 0 ? void 0 : e.message) || e);
                await this.disableBrokenPlugin(plugin.id, plugin.keyName);
            }
        }
    }
    /**
     * 禁用无法加载的插件，避免每次启动都报错
     */
    async disableBrokenPlugin(id, keyName) {
        try {
            await this.pluginInfoEntity.update({ id }, { status: 0 });
            console.warn(`[plugin] 已自动禁用插件: ${keyName} (id=${id})`);
        }
        catch (e) {
            console.error(`[plugin] 禁用插件失败[${keyName}]:`, (e === null || e === void 0 ? void 0 : e.message) || e);
        }
    }
    /**
     * 获得配置
     * @param config
     * @returns
     */
    getConfig(config) {
        // 处理配置为字符串的情况
        if (typeof config === 'string') {
            try {
                config = JSON.parse(config);
            }
            catch (e) {
                return {};
            }
        }
        // 如果配置为空或非对象类型，则返回空对象
        if (!config || typeof config !== 'object') {
            return {};
        }
        const env = this.app.getEnv();
        let isMulti = false;
        for (const key in config) {
            if (key.includes('@')) {
                isMulti = true;
                break;
            }
        }
        return isMulti ? config[`@${env}`] : config;
    }
    /**
     * 获得实例
     * @param content
     * @returns
     */
    async getInstance(content) {
        // 兼容：var/let Plugin = xxx，以及 exports.Plugin = xxx
        const module = { exports: {} };
        const loader = new Function('module', 'exports', `${content}
      return (
        (typeof Plugin !== 'undefined' && Plugin) ||
        module.exports.Plugin ||
        module.exports.default ||
        module.exports
      );`);
        return loader(module, module.exports);
    }
};
exports.PluginCenterService = PluginCenterService;
__decorate([
    (0, core_1.App)(),
    __metadata("design:type", Object)
], PluginCenterService.prototype, "app", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.PluginInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], PluginCenterService.prototype, "pluginInfoEntity", void 0);
__decorate([
    (0, core_1.InjectClient)(cache_manager_1.CachingFactory, 'default'),
    __metadata("design:type", Object)
], PluginCenterService.prototype, "midwayCache", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", core_2.CoolEventManager)
], PluginCenterService.prototype, "coolEventManager", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", info_2.PluginService)
], PluginCenterService.prototype, "pluginService", void 0);
exports.PluginCenterService = PluginCenterService = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Scope)(core_1.ScopeEnum.Singleton)
], PluginCenterService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY2VudGVyLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvcGx1Z2luL3NlcnZpY2UvY2VudGVyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLHlDQVF3QjtBQUN4Qix5QkFBeUI7QUFDekIsNkJBQTZCO0FBQzdCLHlDQUFrRDtBQUNsRCwrQ0FBc0Q7QUFDdEQscUNBQXFDO0FBR3JDLDJEQUFzRTtBQUN0RSw0Q0FBcUQ7QUFDckQsaUNBQXVDO0FBRTFCLFFBQUEsZ0JBQWdCLEdBQUcsYUFBYSxDQUFDO0FBRWpDLFFBQUEsa0JBQWtCLEdBQUcsb0JBQW9CLENBQUM7QUFFdkQ7O0dBRUc7QUFHSSxJQUFNLG1CQUFtQixHQUF6QixNQUFNLG1CQUFtQjtJQUF6QjtRQUNMLE9BQU87UUFDUCxZQUFPLEdBQXFCLElBQUksR0FBRyxFQUFFLENBQUM7UUFFdEMsT0FBTztRQUNQLGdCQUFXLEdBQTRCLElBQUksR0FBRyxFQUFFLENBQUM7SUF1T25ELENBQUM7SUF0TkM7OztPQUdHO0lBQ0gsS0FBSyxDQUFDLElBQUk7UUFDUixJQUFJLENBQUMsT0FBTyxDQUFDLEtBQUssRUFBRSxDQUFDO1FBQ3JCLE1BQU0sSUFBSSxDQUFDLFNBQVMsRUFBRSxDQUFDO1FBQ3ZCLE1BQU0sSUFBSSxDQUFDLFVBQVUsRUFBRSxDQUFDO1FBQ3hCLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxJQUFJLENBQUMsMEJBQWtCLENBQUMsQ0FBQztJQUNqRCxDQUFDO0lBRUQ7OztPQUdHO0lBQ0gsS0FBSyxDQUFDLE9BQU8sQ0FBQyxPQUFlO1FBQzNCLE1BQU0sSUFBSSxDQUFDLFVBQVUsQ0FBQztZQUNwQixPQUFPO1NBQ1IsQ0FBQyxDQUFDO1FBQ0gsSUFBSSxDQUFDLGdCQUFnQixDQUFDLElBQUksQ0FBQywwQkFBa0IsRUFBRSxPQUFPLENBQUMsQ0FBQztJQUMxRCxDQUFDO0lBRUQ7Ozs7T0FJRztJQUNILEtBQUssQ0FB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