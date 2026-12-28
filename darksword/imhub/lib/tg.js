import path from 'node:path';
import fs from 'node:fs';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { Api } from 'telegram';
import { computeCheck } from 'telegram/Password.js';
import { NewMessage } from 'telegram/events/index.js';
import { readJson, writeJson, throttleJson } from './store.js';
import { translateOne } from './translate.js';

const MAX_PER_CHAT = 300;

function fmtDate(d) {
  if (!d) return 0;
  if (typeof d === 'number') return d * 1000;
  if (d instanceof Date) return d.getTime();
  return Number(d) || 0;
}

export class TGEngine {
  constructor({ dataDir, onEvent }) {
    this.dataDir = dataDir;
    this.confFile = path.join(dataDir, 'session.json');
    this.cacheFile = path.join(dataDir, 'cache.json');
    this.msgFile = path.join(dataDir, 'messages.json');

    const conf = readJson(this.confFile, {});
    this.apiId = conf.apiId || 0;
    this.apiHash = conf.apiHash || '';
    this.sessionStr = conf.session || '';
    this.me = conf.me || null;
    this.phone = conf.phone || '';

    const cache = readJson(this.cacheFile, { chats: {} });
    this.chats = cache.chats || {};
    this.messages = readJson(this.msgFile, {});
    this.entities = new Map();

    this.client = null;
    this.state = this.sessionStr ? 'connecting' : 'idle';
    this.pending = null;
    this.lastError = '';
    this.translateQueue = [];
    this.translating = 0;

    this.saveCache = throttleJson(this.cacheFile, () => ({ chats: this.chats }), 900);
    this.saveMsgs = throttleJson(this.msgFile, () => this.messages, 1500);
  }

  async start() {
    if (this.sessionStr && this.apiId && this.apiHash) {
      this.restore().catch((e) => {
        this.state = 'idle';
        this.lastError = (e && e.message) || '恢复失败';
      });
    }
  }

  status() {
    return {
      state: this.state,
      me: this.me,
      apiId: this.apiId || '',
      hasSession: !!this.sessionStr,
      error: this.lastError,
      chats: Object.keys(this.chats).length,
    };
  }

  saveConf() {
    writeJson(this.confFile, {
      apiId: this.apiId,
      apiHash: this.apiHash,
      session: this.sessionStr,
      me: this.me,
      phone: this.phone || '',
    });
  }

  async restore() {
    this.state = 'connecting';
    const client = new TelegramClient(new StringSession(this.sessionStr), this.apiId, this.apiHash, {
      connectionRetries: 5,
      useWSS: true,
      deviceModel: 'Zaka Console',
      systemVersion: 'Win 10',
      appVersion: '1.0.0',
    });
    await client.connect();
    if (!(await client.isUserAuthorized())) {
      this.state = 'idle';
      this.sessionStr = '';
      this.saveConf();
      return { ok: false };
    }
    this.client = client;
    this.state = 'open';
    this.me = await this.fetchMe();
    this.saveConf();
    this.bindEvents();
    this.syncDialogs().catch(() => {});
    return { ok: true, me: this.me };
  }

  async fetchMe() {
    const me = await this.client.getMe();
    return {
      id: String(me.id),
      name: [me.firstName, me.lastName].filter(Boolean).join(' ') || me.username || String(me.id),
      username: me.username || '',
      phone: me.phone || '',
    };
  }

  bindEvents() {
    if (!this.client) return;
    this.client.addEventHandler(async (event) => {
      try {
        const msg = event.message;
        if (!msg) return;
        const peerId = String(msg.chatId || msg.peerId || '');
        const item = this.toItem(msg, peerId);
        this.pushMessage(peerId, item);
        this.onEvent({ kind: 'tg-message', peer: peerId, count: 1 });
      } catch {
        /* 忽略 */
      }
    }, new NewMessage({}));
  }

  async startLogin({ apiId, apiHash, phone }) {
    const id = Number(apiId);
    if (!id || !apiHash) throw new Error('请填写 api_id 和 api_hash');
    const p = String(phone || '').trim();
    if (!/^\+?\d{6,16}$/.test(p)) throw new Error('手机号格式要带国家码，例如 +8613800000000');
    const client = new TelegramClient(new StringSession(''), id, apiHash, {
      connectionRetries: 5,
      useWSS: true,
      deviceModel: 'Zaka Console',
      systemVersion: 'Win 10',
      appVersion: '1.0.0',
    });
    await client.connect();
    const r = await client.sendCode({ apiId: id, apiHash }, p);
    this.client = client;
    this.pending = {
      apiId: id,
      apiHash,
      phone: p,
      phoneCodeHash: r.phoneCodeHash,
      isCodeViaApp: !!r.isCodeViaApp,
    };
    this.state = 'code';
    return {
      ok: true,
      phoneCodeHash: r.phoneCodeHash,
      isCodeViaApp: !!r.isCodeViaApp,
      timeout: r.timeout || 0,
    };
  }

  async submitCode(code) {
    if (!this.pending || !this.client) throw new Error('请先发送验证码');
    const c = String(code || '').trim();
    if (!c) throw new Error('请输入验证码');
    try {
      await this.client.invoke(
        new Api.auth.SignIn({
          phoneNumber: this.pending.phone,
          phoneCodeHash: this.pending.phoneCodeHash,
          phoneCode: c,
        })
      );
    } catch (e) {
      const msg = (e && (e.errorMessage || e.message)) || '';
      if (/SESSION_PASSWORD_NEEDED/.test(msg)) {
        this.state = 'password';
        return { ok: true, needPassword: true };
      }
      throw new Error(this.humanError(msg));
    }
    return await this.finishLogin();
  }

  async submitPassword(password) {
    if (!this.client) throw new Error('会话已失效，请重新登录');
    const pwd = String(password || '');
    if (!pwd) throw new Error('请输入两步验证密码');
    const p = await this.client.invoke(new Api.account.GetPassword());
    await this.client.invoke(new Api.auth.CheckPassword({ password: await computeCheck(p, pwd) }));
    return await this.finishLogin();
  }

  humanError(msg) {
    if (!msg) return '登录失败';
    if (/PHONE_CODE_INVALID/.test(msg)) return '验证码不对';
    if (/PHONE_CODE_EXPIRED/.test(msg)) return '验证码过期了，重新发一次';
    if (/PHONE_NUMBER_INVALID/.test(msg)) return '手机号不对';
    if (/PASSWORD_HASH_INVALID/.test(msg)) return '两步密码不对';
    if (/FLOOD/.test(msg)) return '请求太频繁，等一会儿再试';
    if (/API_ID_INVALID|API_ID_PUBLISHED/.test(msg)) return 'api_id / api_hash 不对，去 my.telegram.org 重新拿一对';
    if (/AUTH_KEY_UNREGISTERED/.test(msg)) return '会话已失效，重新登录';
    return String(msg).slice(0, 160);
  }

  async finishLogin() {
    this.apiId = this.pending.apiId;
    this.apiHash = this.pending.apiHash;
    this.sessionStr = this.client.session.save();
    this.state = 'open';
    this.me = await this.fetchMe();
    this.pending = null;
    this.saveConf();
    this.bindEvents();
    this.syncDialogs().catch(() => {});
    return { ok: true, state: 'open', me: this.me };
  }

  async syncDialogs(limit = 200) {
    if (!this.client) return [];
    const dialogs = await this.client.getDialogs({ limit });
    for (const d of dialogs) {
      const ent = d.entity;
      if (!ent) continue;
      const idStr = String(d.id);
      this.entities.set(idStr, ent);
      const isGroup = !!(d.isGroup || (ent.className && /Chat|Channel/.test(ent.className) && !(ent.className === 'User')));
      const title =
        d.title || d.name || (ent.title || [ent.firstName, ent.lastName].filter(Boolean).join(' ') || String(d.id));
      const prev = this.chats[idStr] || {};
      this.chats[idStr] = {
        ...prev,
        id: idStr,
        title,
        kind: d.isUser ? 'user' : d.isGroup ? 'group' : d.isChannel ? 'channel' : 'other',
        isGroup: !!isGroup,
        unread: d.unreadCount || 0,
        pinned: !!d.pinned,
        archived: !!d.archived,
        lastTs: fmtDate(d.date) || prev.lastTs || 0,
        lastText:
          (d.message && (d.message.message || (d.message.media ? '[' + (d.message.media.className || 'media') + ']' : ''))) ||
          prev.lastText ||
          '',
        username: ent.username || prev.username || '',
        members: ent.participantsCount || prev.members || 0,
        updatedAt: Date.now(),
      };
    }
    this.saveCache();
    return this.listChats();
  }

  toItem(msg, peerId) {
    const text = msg.message || '';
    const senderId = msg.senderId ? String(msg.senderId) : msg.fromId ? String(msg.fromId.userId || '') : '';
    const item = {
      id: String(msg.id),
      jid: peerId,
      ts: fmtDate(msg.date) || Date.now(),
      fromMe: !!msg.out,
      sender: senderId,
      senderPhone: '',
      senderName: msg.out ? (this.me && this.me.name) || '我' : msg.post ? '频道' : senderId,
      type: msg.media ? String(msg.media.className || 'media').toLowerCase() : 'text',
      text,
      trans: '',
      transLang: '',
      quoted: null,
    };
    if (text) this.queueTranslate(item);
    return item;
  }

  queueTranslate(item) {
    this.translateQueue.push(item);
    this.drainTranslate();
  }

  async drainTranslate() {
    if (this.translating >= 3 || !this.translateQueue.length) return;
    const item = this.translateQueue.shift();
    this.translating += 1;
    try {
      const r = await translateOne(item.text, 'zh-CN');
      if (r && r.text && r.text !== item.text) {
        item.trans = r.text;
        item.transLang = r.src || 'auto';
        this.onEvent({ kind: 'tg-translated', peer: item.jid, id: item.id });
      }
    } catch {
      /* 忽略 */
    } finally {
      this.translating -= 1;
      if (this.translateQueue.length) setTimeout(() => this.drainTranslate(), 60).unref?.();
    }
  }

  pushMessage(peerId, item) {
    const arr = this.messages[peerId] || (this.messages[peerId] = []);
    if (arr.some((x) => x.id === item.id)) return;
    arr.push(item);
    if (arr.length > MAX_PER_CHAT) arr.splice(0, arr.length - MAX_PER_CHAT);
    const chat = this.chats[peerId] || { id: peerId, title: peerId, kind: 'other' };
    chat.lastTs = item.ts;
    chat.lastText = (item.text || '[' + item.type + ']').slice(0, 120);
    if (!item.fromMe) chat.unread = (chat.unread || 0) + 1;
    this.chats[peerId] = chat;
    this.saveMsgs();
    this.saveCache();
  }

  listChats(q = '', limit = 200) {
    let rows = Object.values(this.chats);
    if (q) {
      const s = String(q).toLowerCase();
      rows = rows.filter(
        (c) =>
          (c.title || '').toLowerCase().includes(s) ||
          (c.username || '').toLowerCase().includes(s) ||
          (c.lastText || '').toLowerCase().includes(s)
      );
    }
    rows.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));
    return rows.slice(0, Math.min(limit, 500));
  }

  history(peer, { limit = 80, before = 0 } = {}) {
    const arr = this.messages[peer] || [];
    const rows = before ? arr.filter((m) => m.ts < before) : arr;
    return rows.slice(-Math.min(limit, 300));
  }

  async fetchHistory(peer, limit = 60) {
    if (!this.client) throw new Error('Telegram 未登录');
    const ent = await this.resolve(peer);
    const msgs = await this.client.getMessages(ent, { limit: Math.min(limit, 200) });
    const items = [];
    for (const m of msgs.slice().reverse()) {
      const item = this.toItem(m, peer);
      items.push(item);
      const arr = this.messages[peer] || (this.messages[peer] = []);
      if (!arr.some((x) => x.id === item.id)) arr.push(item);
    }
    if ((this.messages[peer] || []).length > MAX_PER_CHAT) {
      const a = this.messages[peer];
      this.messages[peer] = a.slice(-MAX_PER_CHAT);
    }
    this.saveMsgs();
    return items;
  }

  async resolve(peer) {
    if (this.entities.has(String(peer))) return this.entities.get(String(peer));
    const ent = await this.client.getEntity(peer);
    this.entities.set(String(peer), ent);
    return ent;
  }

  inbox(since = 0) {
    const touched = [];
    Object.keys(this.messages).forEach((peer) => {
      const arr = this.messages[peer];
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].ts <= since) break;
        touched.push({ jid: peer, msg: arr[i] });
      }
    });
    touched.sort((a, b) => a.msg.ts - b.msg.ts);
    return {
      state: this.status(),
      chats: this.listChats(),
      messages: touched.slice(-120),
      serverTs: Date.now(),
    };
  }

  async send(peer, text) {
    if (!this.client || this.state !== 'open') throw new Error('Telegram 未登录');
    const ent = await this.resolve(peer);
    const sent = await this.client.sendMessage(ent, { message: String(text || '') });
    const item = this.toItem(sent, String(peer));
    this.pushMessage(String(peer), item);
    return { ok: true, id: item.id };
  }

  async readChat(peer) {
    try {
      if (this.state === 'open') {
        const ent = await this.resolve(peer);
        await this.client.markAsRead(ent);
      }
    } catch {
      /* 忽略 */
    }
    if (this.chats[peer]) {
      this.chats[peer].unread = 0;
      this.saveCache();
    }
  }

  contactsList() {
    return Object.values(this.chats)
      .filter((c) => c.kind === 'user')
      .map((c) => ({ id: c.id, name: c.title, username: c.username || '' }));
  }

  /** 后台全参导入：api_id / api_hash / StringSession 直接恢复，免验证码 */
  importCreds({ apiId, apiHash, session, phone } = {}) {
    if (!session) throw new Error('缺少 session 全参');
    if (!apiId || !apiHash) throw new Error('缺少 api_id / api_hash');
    this.apiId = Number(apiId) || 0;
    this.apiHash = String(apiHash);
    this.sessionStr = String(session);
    if (phone) this.phone = String(phone);
    this.saveConf();
    return { apiId: this.apiId, sessionLen: this.sessionStr.length };
  }

  /** 导出当前登录态全参 */
  exportCreds() {
    let session = this.sessionStr || '';
    try {
      if (this.client && this.state === 'open') session = this.client.session.save();
    } catch {
      /* 用已存 session */
    }
    return {
      apiId: this.apiId || 0,
      apiHash: this.apiHash || '',
      session,
      phone: (this.me && this.me.phone) || this.phone || '',
      name: (this.me && this.me.name) || '',
    };
  }

  async logout() {
    try {
      if (this.client) await this.client.logOut();
    } catch {
      /* 忽略 */
    }
    try {
      if (this.client) await this.client.disconnect();
    } catch {
      /* 忽略 */
    }
    this.client = null;
    this.sessionStr = '';
    this.me = null;
    this.state = 'idle';
    this.pending = null;
    this.chats = {};
    this.messages = {};
    this.entities.clear();
    this.saveConf();
    writeJson(this.cacheFile, { chats: {} });
    writeJson(this.msgFile, {});
    this.onEvent({ kind: 'tg-status', state: 'idle' });
    return { ok: true };
  }
}
