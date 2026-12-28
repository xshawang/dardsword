import path from 'node:path';
import fs from 'node:fs';
import QRCode from 'qrcode';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  makeCacheableSignalKeyStore,
  jidNormalizedUser,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { readJson, writeJson, throttleJson } from './store.js';
import { translateOne } from './translate.js';

const MAX_PER_CHAT = 300;
const MAX_CHATS = 600;

function safeText(msg) {
  const m = msg || {};
  return (
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && (m.imageMessage.caption || '')) ||
    (m.videoMessage && (m.videoMessage.caption || '')) ||
    (m.documentMessage && (m.documentMessage.fileName || '')) ||
    (m.audioMessage ? '[语音]' : '') ||
    (m.stickerMessage ? '[贴图]' : '') ||
    (m.locationMessage || m.liveLocationMessage ? '[位置]' : '') ||
    (m.contactMessage || m.contactsArrayMessage ? '[联系人名片]' : '') ||
    (m.pollCreationMessage || m.pollCreationMessageV3 ? '[投票]' : '') ||
    (m.reactionMessage ? '[表情回应]' : '') ||
    (m.protocolMessage ? '[系统]' : '') ||
    ''
  );
}

function kindOf(msg) {
  const m = msg || {};
  const k = Object.keys(m)[0] || 'unknown';
  const map = {
    conversation: 'text',
    extendedTextMessage: 'text',
    imageMessage: 'image',
    videoMessage: 'video',
    audioMessage: 'audio',
    documentMessage: 'doc',
    stickerMessage: 'sticker',
    locationMessage: 'location',
    liveLocationMessage: 'location',
    contactMessage: 'contact',
    contactsArrayMessage: 'contact',
    pollCreationMessage: 'poll',
    reactionMessage: 'reaction',
    protocolMessage: 'system',
  };
  return map[k] || k;
}

function jidKind(jid) {
  if (!jid) return 'unknown';
  if (jid.endsWith('@g.us')) return 'group';
  if (jid.endsWith('@broadcast')) return 'status';
  if (jid.endsWith('@newsletter')) return 'channel';
  if (jid.includes('@s.whatsapp.net')) return 'user';
  if (jid.includes('@lid')) return 'user';
  return 'other';
}

function phoneOf(jid) {
  if (!jid) return '';
  return String(jid).split('@')[0].split(':')[0];
}

export class WAEngine {
  constructor({ dataDir, onEvent }) {
    this.dataDir = dataDir;
    this.authDir = path.join(dataDir, 'auth');
    this.cacheFile = path.join(dataDir, 'cache.json');
    this.msgFile = path.join(dataDir, 'messages.json');
    this.onEvent = onEvent || (() => {});

    const cache = readJson(this.cacheFile, { chats: {}, contacts: {} });
    this.chats = cache.chats || {};
    this.contacts = cache.contacts || {};
    this.messages = readJson(this.msgFile, {});
    this.me = cache.me || null;

    this.state = 'idle';
    this.qr = '';
    this.lastError = '';
    this.sock = null;
    this.retry = 0;
    this.connectedAt = 0;
    this.translateQueue = [];
    this.translating = 0;

    this.saveCache = throttleJson(this.cacheFile, () => ({
      chats: this.chats,
      contacts: this.contacts,
      me: this.me,
    }));
    this.saveMsgs = throttleJson(this.msgFile, () => this.messages, 1500);
  }

  /** 首次启动：有历史会话就直接恢复 */
  async start() {
    const hasCreds = fs.existsSync(path.join(this.authDir, 'creds.json'));
    if (hasCreds) this.connect().catch(() => {});
    else this.state = 'idle';
  }

  status() {
    return {
      state: this.state,
      qr: this.state === 'qr' ? this.qr : '',
      me: this.me,
      error: this.lastError,
      connectedAt: this.connectedAt,
      connectingFor: this._connectingAt ? Date.now() - this._connectingAt : 0,
      chats: Object.keys(this.chats).length,
      hasSession: fs.existsSync(path.join(this.authDir, 'creds.json')),
    };
  }

  async connect(force = false) {
    const startedAt = Date.now();
    if (!force) {
      if (this._connectingAt && Date.now() - this._connectingAt < 90000) return;
      if (this.state === 'open') return;
    }
    if (force && this.sock) {
      try { this.sock.end(undefined); } catch { /* 忽略 */ }
      this.sock = null;
    }
    this._connectingAt = startedAt;
    this.state = 'connecting';
    this.lastError = '';
    this.onEvent({ kind: 'wa-status', state: this.state });

    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
    let version;
    try {
      ({ version } = await fetchLatestBaileysVersion());
    } catch {
      version = [2, 3000, 1023223821];
    }

    const silent = pino({ level: process.env.WA_LOG || 'silent' });

    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, silent),
      },
      logger: silent,
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: true,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      getMessage: async () => undefined,
    });
    this.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (u) => {
      const { connection, lastDisconnect, qr } = u || {};
      if (qr) {
        try {
          this.qr = await QRCode.toDataURL(qr, { margin: 1, width: 300 });
        } catch {
          this.qr = '';
        }
        this._connectingAt = 0;
        this.state = 'qr';
        this.onEvent({ kind: 'wa-status', state: 'qr' });
      }
      if (connection === 'open') {
        this._connectingAt = 0;
        this.state = 'open';
        this.retry = 0;
        this.connectedAt = Date.now();
        this.qr = '';
        this.me = {
          id: sock.user && sock.user.id,
          lid: sock.user && sock.user.lid,
          name: sock.user && sock.user.name,
          phone: phoneOf(sock.user && sock.user.id),
        };
        this.saveCache();
        this.onEvent({ kind: 'wa-status', state: 'open', me: this.me });
      }
      if (connection === 'close') {
        const code =
          lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
            ? lastDisconnect.error.output.statusCode
            : 0;
        this.connectedAt = 0;
        if (code === DisconnectReason.loggedOut) {
          this.state = 'logged_out';
          this.qr = '';
          this.me = null;
          this.lastError = '';
          this.onEvent({ kind: 'wa-status', state: 'logged_out' });
          return;
        }
        this.state = 'connecting';
        this.onEvent({ kind: 'wa-status', state: 'connecting', code });
        this.retry += 1;
        const delay = Math.min(30000, 2000 * Math.min(this.retry, 6));
        setTimeout(() => {
          if (this.state !== 'open' && this.state !== 'logged_out') this.connect(true).catch(() => {});
        }, delay).unref?.();
      }
    });

    sock.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
      (chats || []).forEach((c) => this.upsertChat(c));
      (contacts || []).forEach((c) => this.upsertContact(c));
      (messages || []).slice(-4000).forEach((m) => this.ingestMessage(m, false));
      this.saveCache();
      this.saveMsgs();
    });

    sock.ev.on('chats.upsert', (list) => {
      (list || []).forEach((c) => this.upsertChat(c));
      this.saveCache();
    });
    sock.ev.on('chats.update', (list) => {
      (list || []).forEach((c) => this.upsertChat(c, true));
      this.saveCache();
    });
    sock.ev.on('contacts.upsert', (list) => {
      (list || []).forEach((c) => this.upsertContact(c));
      this.saveCache();
    });
    sock.ev.on('contacts.update', (list) => {
      (list || []).forEach((c) => this.upsertContact(c, true));
      this.saveCache();
    });
    sock.ev.on('messages.upsert', ({ messages, type }) => {
      (messages || []).forEach((m) => this.ingestMessage(m, true));
      this.saveMsgs();
      this.saveCache();
      if (type === 'notify') this.onEvent({ kind: 'wa-message', count: (messages || []).length });
    });
    sock.ev.on('message-receipt.update', () => {});
  }

  upsertContact(c, patchOnly = false) {
    if (!c || !c.id) return;
    const jid = jidNormalizedUser(c.id);
    const prev = this.contacts[jid] || {};
    const next = {
      jid,
      phone: phoneOf(jid),
      name: c.name || c.verifiedName || prev.name || c.notify || prev.notify || '',
      notify: c.notify || prev.notify || '',
      verifiedName: c.verifiedName || prev.verifiedName || '',
      status: c.status !== undefined ? c.status : prev.status,
      imgUrl: prev.imgUrl,
      updatedAt: Date.now(),
    };
    if (patchOnly && !c.name && !c.notify && !c.verifiedName && !c.status) return;
    this.contacts[jid] = next;
  }

  upsertChat(c, patchOnly = false) {
    if (!c || !c.id) return;
    const jid = jidNormalizedUser(c.id);
    const prev = this.chats[jid] || {};
    const kind = jidKind(jid);
    const next = {
      ...prev,
      jid,
      kind,
      phone: kind === 'user' ? phoneOf(jid) : '',
      name:
        c.name ||
        prev.name ||
        (c.subject || '') ||
        (this.contacts[jid] && this.contacts[jid].name) ||
        phoneOf(jid),
      subject: c.subject || prev.subject || '',
      isGroup: kind === 'group',
      unread: c.unreadCount !== undefined ? c.unreadCount : prev.unread || 0,
      archived: c.archived !== undefined ? !!c.archived : !!prev.archived,
      pinned: c.pinned !== undefined ? !!c.pinned : !!prev.pinned,
      lastTs: c.conversationTimestamp
        ? Number(c.conversationTimestamp) * 1000
        : prev.lastTs || 0,
      updatedAt: Date.now(),
    };
    if (patchOnly && !c.name && !c.subject && c.unreadCount === undefined) {
      next.lastTs = prev.lastTs || next.lastTs;
    }
    this.chats[jid] = next;
    this.trimChats();
  }

  trimChats() {
    const keys = Object.keys(this.chats);
    if (keys.length <= MAX_CHATS) return;
    keys
      .sort((a, b) => (this.chats[a].lastTs || 0) - (this.chats[b].lastTs || 0))
      .slice(0, keys.length - MAX_CHATS)
      .forEach((k) => {
        delete this.chats[k];
        delete this.messages[k];
      });
  }

  ingestMessage(raw, live) {
    if (!raw || !raw.key) return;
    const key = raw.key;
    const jid = jidNormalizedUser(key.remoteJid || '');
    if (!jid) return;
    const ts = Number(raw.messageTimestamp || 0) * 1000 || Date.now();
    const m = raw.message || {};
    const text = safeText(m);
    const id = key.id || String(ts);
    const fromMe = !!key.fromMe;
    const senderJid = fromMe ? (this.me && this.me.id) || '' : key.participant ? jidNormalizedUser(key.participant) : jid;
    const contact = this.contacts[senderJid] || {};
    const item = {
      id,
      jid,
      ts,
      fromMe,
      sender: senderJid,
      senderPhone: phoneOf(senderJid),
      senderName: fromMe ? (this.me && this.me.name) || '我' : contact.name || contact.notify || raw.pushName || phoneOf(senderJid),
      type: kindOf(m),
      text,
      trans: '',
      transLang: '',
      quoted: m.extendedTextMessage && m.extendedTextMessage.contextInfo
        ? {
            id: m.extendedTextMessage.contextInfo.stanzaId,
            text: safeText(m.extendedTextMessage.contextInfo.quotedMessage || {}),
            sender:
              (m.extendedTextMessage.contextInfo.participant &&
                phoneOf(m.extendedTextMessage.contextInfo.participant)) ||
              '',
          }
        : null,
    };

    const arr = this.messages[jid] || (this.messages[jid] = []);
    if (arr.some((x) => x.id === id)) return;
    arr.push(item);
    if (arr.length > MAX_PER_CHAT) arr.splice(0, arr.length - MAX_PER_CHAT);

    const chat = this.chats[jid] || {
      jid,
      kind: jidKind(jid),
      name: this.contacts[jid] ? this.contacts[jid].name : phoneOf(jid),
      unread: 0,
    };
    chat.lastTs = ts;
    chat.lastText = text ? text.slice(0, 120) : '[' + item.type + ']';
    chat.lastFromMe = fromMe;
    if (live && !fromMe) chat.unread = (chat.unread || 0) + (chat.unreadFloor ? 0 : 1);
    chat.updatedAt = Date.now();
    this.chats[jid] = chat;

    if (text) this.queueTranslate(item, jid);
  }

  queueTranslate(item, jid) {
    this.translateQueue.push({ item, jid });
    this.drainTranslate();
  }

  async drainTranslate() {
    if (this.translating >= 3 || !this.translateQueue.length) return;
    const job = this.translateQueue.shift();
    this.translating += 1;
    try {
      const r = await translateOne(job.item.text, 'zh-CN');
      if (r && r.text && r.text !== job.item.text) {
        job.item.trans = r.text;
        job.item.transLang = r.src || 'auto';
        this.onEvent({ kind: 'wa-translated', jid: job.jid, id: job.item.id });
      }
    } catch {
      /* 忽略 */
    } finally {
      this.translating -= 1;
      if (this.translateQueue.length) setTimeout(() => this.drainTranslate(), 60).unref?.();
    }
  }

  listChats({ q = '', limit = 200 } = {}) {
    let rows = Object.values(this.chats);
    if (q) {
      const s = String(q).toLowerCase();
      rows = rows.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(s) ||
          (c.phone || '').includes(s) ||
          (c.lastText || '').toLowerCase().includes(s)
      );
    }
    rows.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));
    return rows.slice(0, Math.min(limit, 600)).map((c) => ({
      jid: c.jid,
      name: c.name || c.phone || c.jid,
      phone: c.phone || '',
      kind: c.kind || jidKind(c.jid),
      isGroup: !!c.isGroup,
      unread: c.unread || 0,
      lastTs: c.lastTs || 0,
      lastText: c.lastText || '',
      lastFromMe: !!c.lastFromMe,
    }));
  }

  history(jid, { limit = 80, before = 0 } = {}) {
    const arr = this.messages[jid] || [];
    let rows = arr;
    if (before) rows = rows.filter((m) => m.ts < before);
    return rows.slice(-Math.min(limit, 300));
  }

  inbox(since = 0) {
    const ids = [];
    const touched = [];
    Object.keys(this.messages).forEach((jid) => {
      const arr = this.messages[jid];
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].ts <= since) break;
        ids.push({ jid, msg: arr[i] });
      }
    });
    ids.sort((a, b) => a.msg.ts - b.msg.ts);
    const tail = ids.slice(-120);
    tail.forEach((x) => touched.push({ jid: x.jid, msg: x.msg }));
    return {
      state: this.status(),
      chats: this.listChats({ limit: 200 }),
      messages: touched,
      serverTs: Date.now(),
    };
  }

  async send(jid, text) {
    if (!this.sock || this.state !== 'open') throw new Error('WhatsApp 未登录');
    const r = await this.sock.sendMessage(jid, { text: String(text || '') });
    if (r) this.ingestMessage(r, false);
    this.saveMsgs();
    this.saveCache();
    return { ok: true, id: r && r.key && r.key.id };
  }

  async markRead(jid) {
    if (this.chats[jid]) {
      this.chats[jid].unread = 0;
      this.chats[jid].unreadFloor = true;
      this.saveCache();
    }
    try {
      if (this.state === 'open') await this.sock.readMessages([{ remoteJid: jid, id: '' }]);
    } catch {
      /* 忽略 */
    }
  }

  contactsList(q = '') {
    let rows = Object.values(this.contacts);
    if (q) {
      const s = q.toLowerCase();
      rows = rows.filter(
        (c) => (c.name || '').toLowerCase().includes(s) || (c.phone || '').includes(s)
      );
    }
    return rows.slice(0, 2000);
  }

  groups() {
    return Object.values(this.chats)
      .filter((c) => c.isGroup)
      .map((c) => ({ jid: c.jid, name: c.name || c.subject, unread: c.unread || 0, lastTs: c.lastTs || 0 }));
  }

  async logout() {
    try {
      if (this.sock && this.state === 'open') await this.sock.logout();
    } catch {
      /* 忽略 */
    }
    this.sock = null;
    this._connectingAt = 0;
    this.state = 'idle';
    this.qr = '';
    this.me = null;
    this.chats = {};
    this.contacts = {};
    this.messages = {};
    try {
      fs.rmSync(this.authDir, { recursive: true, force: true });
    } catch {
      /* 忽略 */
    }
    writeJson(this.cacheFile, { chats: {}, contacts: {}, me: null });
    writeJson(this.msgFile, {});
    this.onEvent({ kind: 'wa-status', state: 'idle' });
    return { ok: true };
  }

  /** 后台全参导入：把一份完整 creds 写进 auth 目录，之后连接免扫码 */
  importCreds(creds) {
    if (!creds || typeof creds !== 'object') throw new Error('creds 内容为空');
    fs.mkdirSync(this.authDir, { recursive: true });
    fs.writeFileSync(path.join(this.authDir, 'creds.json'), JSON.stringify(creds, null, 2), { mode: 0o600 });
    const id = (creds.me && creds.me.id) || '';
    this.me = {
      id,
      lid: (creds.me && creds.me.lid) || '',
      name: (creds.me && creds.me.name) || id,
      phone: phoneOf(id),
    };
    this.saveCache();
    return {
      id,
      phone: this.me.phone,
      name: this.me.name,
      registrationId: creds.registrationId || '',
    };
  }

  /** 从当前登录态导出全参 */
  exportCreds() {
    const f = path.join(this.authDir, 'creds.json');
    if (!fs.existsSync(f)) return null;
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch {
      return null;
    }
  }

  hasLocalCreds() {
    return fs.existsSync(path.join(this.authDir, 'creds.json'));
  }
}
