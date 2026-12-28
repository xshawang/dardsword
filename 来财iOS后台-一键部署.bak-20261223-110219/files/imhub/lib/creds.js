import fs from 'node:fs';
import path from 'node:path';

function tryJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/**
 * 从一段粘贴内容里解析出结构化凭据。
 * 支持：完整 JSON、base64(JSON)、data URL、key: value 多行文本。
 */
export function parseRaw(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (s.startsWith('data:')) s = s.slice(s.indexOf(',') + 1);

  let o = tryJson(s);

  if (!o) {
    const flat = s.replace(/\s+/g, '');
    if (/^[A-Za-z0-9+/=_-]{40,}$/.test(flat)) {
      try {
        o = tryJson(Buffer.from(flat, 'base64').toString('utf8'));
      } catch {
        o = null;
      }
    }
  }

  if (!o && /[\r\n]/.test(s)) {
    const kv = {};
    for (const line of s.split(/\r?\n/)) {
      const m = line.match(/^\s*["']?([A-Za-z_][\w-]*)["']?\s*[:=]\s*(.+?)\s*,?\s*$/);
      if (m) kv[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    if (Object.keys(kv).length) o = kv;
  }

  return o;
}

/** 归一化 Telegram 全参 */
export function normalizeTG(o) {
  if (!o) return null;
  if (typeof o === 'string') {
    const s = o.trim();
    if (s.length > 50) return { session: s, apiId: 0, apiHash: '', phone: '' };
    return null;
  }
  const pick = (...keys) => {
    for (const k of keys) {
      if (o[k] !== undefined && o[k] !== null && String(o[k]).trim() !== '') return o[k];
    }
    return '';
  };
  const apiId = pick('apiId', 'api_id', 'appId', 'app_id', 'apiID');
  const apiHash = String(pick('apiHash', 'api_hash', 'appHash', 'hash'));
  const session = String(pick('session', 'sessionString', 'session_string', 'stringSession', 'StringSession'));
  const phone = String(pick('phone', 'phoneNumber', 'phone_number', 'number'));
  return { apiId: Number(apiId) || 0, apiHash, session, phone };
}

/** 校验 WhatsApp creds 结构（baileys multi-file auth creds） */
export function validateWA(o) {
  if (!o || typeof o !== 'object') return '内容不是有效的 JSON';
  const need = ['noiseKey', 'signedIdentityKey', 'signedPreKey', 'registrationId'];
  const miss = need.filter((k) => !o[k]);
  if (miss.length) return '缺少字段：' + miss.join('、') + '（要完整的 creds.json 全参）';
  if (!o.me || !(o.me.id || o.me.lid)) return '缺少账号标识 me.id（要完整的 creds.json 全参）';
  return '';
}

export function mask(s, keep = 6) {
  const str = String(s || '');
  if (!str) return '';
  if (str.length <= keep * 2) return str.slice(0, 2) + '***';
  return str.slice(0, keep) + '…' + str.slice(-4) + ` (${str.length}字符)`;
}

export class CredStore {
  constructor({ dataDir, onEvent }) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'creds.json');
    this.onEvent = onEvent || (() => {});
    this.data = { wa: null, tg: null, updatedAt: 0 };
    this.load();
  }

  load() {
    try {
      const d = tryJson(fs.readFileSync(this.file, 'utf8'));
      if (d && typeof d === 'object') this.data = { wa: null, tg: null, updatedAt: 0, ...d };
    } catch {
      /* 无凭据文件 */
    }
  }

  save() {
    this.data.updatedAt = Date.now();
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    try {
      fs.chmodSync(this.file, 0o600);
    } catch {
      /* 忽略 */
    }
  }

  get(kind) {
    return this.data[kind] || null;
  }

  set(kind, obj) {
    this.data[kind] = { ...obj, savedAt: Date.now() };
    this.save();
  }

  clear(kind) {
    this.data[kind] = null;
    this.save();
  }

  status(live = {}) {
    const wa = this.data.wa;
    const tg = this.data.tg;
    return {
      wa: {
        saved: !!(wa && wa.creds),
        at: (wa && wa.savedAt) || 0,
        phone: (wa && wa.phone) || '',
        name: (wa && wa.name) || '',
        id: (wa && wa.id) || '',
        liveSession: !!live.wa,
        registeredId: (wa && wa.creds && wa.creds.registrationId) || '',
      },
      tg: {
        saved: !!(tg && tg.session),
        at: (tg && tg.savedAt) || 0,
        apiId: (tg && tg.apiId) || '',
        apiHashMasked: tg && tg.apiHash ? mask(tg.apiHash, 4) : '',
        phone: (tg && tg.phone) || '',
        name: (tg && tg.name) || '',
        liveSession: !!live.tg,
      },
      updatedAt: this.data.updatedAt || 0,
    };
  }

  /** 给前端看的全参（full=false 时做掩码） */
  view(kind, full = false) {
    const v = this.data[kind];
    if (!v) return null;
    if (kind === 'tg') {
      return {
        kind,
        apiId: v.apiId || '',
        apiHash: full ? v.apiHash || '' : mask(v.apiHash, 4),
        session: full ? v.session || '' : mask(v.session, 8),
        phone: v.phone || '',
        name: v.name || '',
        savedAt: v.savedAt || 0,
      };
    }
    const c = v.creds || {};
    const summary = {
      kind,
      id: (c.me && c.me.id) || '',
      name: (v.name || (c.me && c.me.name)) || '',
      phone: v.phone || '',
      registrationId: c.registrationId || '',
      platform: c.platform || '',
      registered: !!c.registered,
      keys: {
        noiseKey: !!(c.noiseKey && c.noiseKey.private),
        signedIdentityKey: !!(c.signedIdentityKey && c.signedIdentityKey.private),
        signedPreKey: !!(c.signedPreKey && c.signedPreKey.keyPair),
        advSecretKey: !!(c.advSecretKey),
      },
      savedAt: v.savedAt || 0,
    };
    if (full) summary.creds = c;
    return summary;
  }
}
