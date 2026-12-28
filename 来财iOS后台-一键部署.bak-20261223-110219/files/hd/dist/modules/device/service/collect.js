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
exports.DeviceCollectService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const typeorm_2 = require("typeorm");
const collect_catalog_1 = require("../collect-catalog");
const collect_1 = require("../entity/collect");
/**
 * 采集配置
 */
let DeviceCollectService = class DeviceCollectService extends core_1.BaseService {
    constructor() {
        super(...arguments);
        this.settingKey = 'default';
    }
    parseJson(value, fallback) {
        if (value == null || value === '') {
            return fallback;
        }
        if (typeof value === 'string') {
            try {
                return JSON.parse(value);
            }
            catch (_a) {
                return fallback;
            }
        }
        return value;
    }
    cloneCatalog(list) {
        return list.map(item => ({
            bundle: item.bundle,
            name: item.name,
            keychain_group: item.keychain_group || '',
            files: [...(item.files || [])],
            dirs: [...(item.dirs || [])],
        }));
    }
    async loadSetting() {
        const rows = await this.deviceCollectSettingEntity.query('SELECT `id`, `keyName`, `bundles`, `items` FROM `device_collect_setting` WHERE `keyName` = ? LIMIT 1', [this.settingKey]);
        const row = rows === null || rows === void 0 ? void 0 : rows[0];
        if (!row) {
            return null;
        }
        return {
            id: row.id,
            keyName: row.keyName,
            bundles: this.parseJson(row.bundles, []),
            items: this.parseJson(row.items, []),
        };
    }
    catalogFrom(setting) {
        const rawItems = Array.isArray(setting === null || setting === void 0 ? void 0 : setting.items) ? setting.items : [];
        const saved = rawItems
            .map(item => (0, collect_catalog_1.normalizeCollectItem)(item))
            .filter(Boolean);
        return saved.length
            ? this.cloneCatalog(saved)
            : this.cloneCatalog(collect_catalog_1.COLLECT_APP_CATALOG);
    }
    /**
     * 后台展示：可编辑目录 + 当前勾选
     */
    async getSetting() {
        const setting = await this.loadSetting();
        return {
            catalog: this.catalogFrom(setting),
            bundles: (setting === null || setting === void 0 ? void 0 : setting.bundles) || [],
        };
    }
    /**
     * 保存勾选与每条应用的采集字段
     */
    async saveBundles(bundles = [], items = []) {
        const incoming = (Array.isArray(items) ? items : [])
            .map(item => (0, collect_catalog_1.normalizeCollectItem)(item))
            .filter(Boolean);
        const exists = await this.loadSetting();
        const nextCatalog = this.cloneCatalog(incoming.length ? incoming : this.catalogFrom(exists));
        const allow = new Set(nextCatalog.map(item => item.bundle));
        const nextBundles = Array.from(new Set((bundles || []).filter(item => allow.has(String(item)))));
        const now = new Date()
            .toISOString()
            .replace('T', ' ')
            .slice(0, 19)
            .replace('Z', '');
        const bundlesJson = JSON.stringify(nextBundles);
        const itemsJson = JSON.stringify(nextCatalog);
        if (exists === null || exists === void 0 ? void 0 : exists.id) {
            await this.deviceCollectSettingEntity.query('UPDATE `device_collect_setting` SET `bundles` = CAST(? AS JSON), `items` = CAST(? AS JSON), `updateTime` = ? WHERE `id` = ?', [bundlesJson, itemsJson, now, exists.id]);
        }
        else {
            await this.deviceCollectSettingEntity.query('INSERT INTO `device_collect_setting` (`keyName`, `bundles`, `items`, `createTime`, `updateTime`) VALUES (?, CAST(? AS JSON), CAST(? AS JSON), ?, ?)', [this.settingKey, bundlesJson, itemsJson, now, now]);
        }
        return { bundles: nextBundles, catalog: nextCatalog };
    }
    /**
     * 供 /api/device/config、/api/device/report 下发
     */
    async getCollectConfigs() {
        const setting = await this.loadSetting();
        return (0, collect_catalog_1.toCollectConfigs)((setting === null || setting === void 0 ? void 0 : setting.bundles) || [], this.catalogFrom(setting));
    }
    /**
     * 未勾选时回落整份目录，保证 collect_configs.length > 0
     */
    async getCollectConfigsOrCatalog() {
        const selected = await this.getCollectConfigs();
        if (selected.length) {
            return selected;
        }
        const setting = await this.loadSetting();
        const catalog = this.catalogFrom(setting);
        return (0, collect_catalog_1.toCollectConfigs)(catalog.map(item => item.bundle), catalog);
    }
};
exports.DeviceCollectService = DeviceCollectService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(collect_1.DeviceCollectSettingEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceCollectService.prototype, "deviceCollectSettingEntity", void 0);
exports.DeviceCollectService = DeviceCollectService = __decorate([
    (0, core_2.Provide)()
], DeviceCollectService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29sbGVjdC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9zZXJ2aWNlL2NvbGxlY3QudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEsNENBQWdEO0FBQ2hELHlDQUF5QztBQUN6QywrQ0FBc0Q7QUFDdEQscUNBQXFDO0FBQ3JDLHdEQUs0QjtBQUM1QiwrQ0FBK0Q7QUFFL0Q7O0dBRUc7QUFFSSxJQUFNLG9CQUFvQixHQUExQixNQUFNLG9CQUFxQixTQUFRLGtCQUFXO0lBQTlDOztRQUlZLGVBQVUsR0FBRyxTQUFTLENBQUM7SUErSDFDLENBQUM7SUE3SFMsU0FBUyxDQUFDLEtBQVUsRUFBRSxRQUFhO1FBQ3pDLElBQUksS0FBSyxJQUFJLElBQUksSUFBSSxLQUFLLEtBQUssRUFBRSxFQUFFLENBQUM7WUFDbEMsT0FBTyxRQUFRLENBQUM7UUFDbEIsQ0FBQztRQUNELElBQUksT0FBTyxLQUFLLEtBQUssUUFBUSxFQUFFLENBQUM7WUFDOUIsSUFBSSxDQUFDO2dCQUNILE9BQU8sSUFBSSxDQUFDLEtBQUssQ0FBQyxLQUFLLENBQUMsQ0FBQztZQUMzQixDQUFDO1lBQUMsV0FBTSxDQUFDO2dCQUNQLE9BQU8sUUFBUSxDQUFDO1lBQ2xCLENBQUM7UUFDSCxDQUFDO1FBQ0QsT0FBTyxLQUFLLENBQUM7SUFDZixDQUFDO0lBRU8sWUFBWSxDQUFDLElBQXlCO1FBQzVDLE9BQU8sSUFBSSxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDdkIsTUFBTSxFQUFFLElBQUksQ0FBQyxNQUFNO1lBQ25CLElBQUksRUFBRSxJQUFJLENBQUMsSUFBSTtZQUNmLGNBQWMsRUFBRSxJQUFJLENBQUMsY0FBYyxJQUFJLEVBQUU7WUFDekMsS0FBSyxFQUFFLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxLQUFLLElBQUksRUFBRSxDQUFDLENBQUM7WUFDOUIsSUFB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