#!/usr/bin/env node
/**
 * imhub —— WhatsApp / Telegram 会话中枢
 * 只监听 127.0.0.1:7097，对外统一由 dc-gateway（带主面板 JWT 校验）转发。
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WAEngine } from './lib/wa.js';
import { TGEngine } from './lib/tg.js';
import { translateOne, LANGS } from './lib/translate.js';
import { CredStore, parseRaw, normalizeTG, validateWA } from './lib/creds.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.IMHUB_PORT || 7097);
const DATA = process.env.IMHUB_DATA || path.join(__dirname, 'data');
fs.mkdirSync(path.join(DATA, 'wa'), { recursive: true });
fs.mkdirSync(path.join(DATA, 'tg'), { recursive: true });

const events = [];
function onEvent(e) {
  events.push({ ...e, ts: Date.now() });
  if (events.length > 400) events.splice(0, events.length - 400);
  // 扫码/验证码登录成功后，自动把全参回存到后台，下次一键直登
  try {
    if (e && e.kind === 'wa-status' && e.state === 'open') {
      const c = wa.exportCreds();
      if (c) {
        creds.set('wa', {
          creds: c,
          phone: (wa.me && wa.me.phone) || '',
          name: (wa.me && (wa.me.name || wa.me.id)) || '',
          id: (wa.me && wa.me.id) || '',
        });
      }
    }
  } catch {
    /* 忽略 */
  }
}

const wa = new WAEngine({ dataDir: path.join(DATA, 'wa'), onEvent });
const tg = new TGEngine({ dataDir: path.join(DATA, 'tg'), onEvent });
const creds = new CredStore({ dataDir: DATA, onEvent });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 2 * 1024 * 1024) return;
      raw += c;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

const routes = [
  // ---------- 公共 ----------
  ['GET', /^\/health$/, async () => ({
    ok: true,
    wa: wa.status().state,
    tg: tg.status().state,
    uptime: Math.round(process.uptime()),
    node: process.version,
  })],
  ['GET', /^\/langs$/, async () => ({ list: LANGS })],
  ['POST', /^\/translate$/, async (req) => {
    const b = await readBody(req);
    const target = String(b.target || 'zh-CN');
    const text = String(b.text || '');
    if (!text) return { ok: false, error: '文本为空' };
    const r = await translateOne(text, target);
    return { ok: !r.failed, text: r.text, src: r.src, target, cached: !!r.cached };
  }],
  ['POST', /^\/translate\/batch$/, async (req) => {
    const b = await readBody(req);
    const target = String(b.target || 'zh-CN');
    const list = Array.isArray(b.texts) ? b.texts.slice(0, 40) : [];
    const results = [];
    for (let i = 0; i < list.length; i += 4) {
      const chunk = list.slice(i, i + 4);
      const part = await Promise.all(
        chunk.map(async (t) => {
          const r = await translateOne(String(t || ''), target);
          return { ok: !r.failed, text: r.text || '', src: r.src || '' };
        })
      );
      results.push(...part);
    }
    return { ok: true, target, results };
  }],

  // ---------- WhatsApp ----------
  ['GET', /^\/wa\/status$/, async () => ({ ok: true, ...wa.status() })],
  ['POST', /^\/wa\/connect$/, async (req) => {
    const b = await readBody(req);
    await wa.connect(!!b.force);
    return { ok: true, state: wa.state };
  }],
  ['POST', /^\/wa\/logout$/, async () => await wa.logout()],
  ['GET', /^\/wa\/chats$/, async (req, url) => ({
    ok: true,
    list: wa.listChats({ q: url.searchParams.get('q') || '', limit: Number(url.searchParams.get('limit') || 200) }),
  })],
  ['GET', /^\/wa\/messages$/, async (req, url) => {
    const jid = url.searchParams.get('jid') || '';
    if (!jid) return { ok: false, error: '缺少会话' };
    await wa.markRead(jid);
    return {
      ok: true,
      list: wa.history(jid, {
        limit: Number(url.searchParams.get('limit') || 80),
        before: Number(url.searchParams.get('before') || 0),
      }),
    };
  }],
  ['POST', /^\/wa\/send$/, async (req) => {
    const b = await readBody(req);
    if (!b.jid) return { ok: false, error: '缺少会话' };
    if (!String(b.text || '').trim()) return { ok: false, error: '内容为空' };
    return await wa.send(b.jid, b.text);
  }],
  ['POST', /^\/wa\/read$/, async (req) => {
    const b = await readBody(req);
    await wa.markRead(b.jid);
    return { ok: true };
  }],
  ['GET', /^\/wa\/inbox$/, async (req, url) => ({
    ok: true,
    ...wa.inbox(Number(url.searchParams.get('since') || 0)),
  })],
  ['GET', /^\/wa\/contacts$/, async (req, url) => ({
    ok: true,
    list: wa.contactsList(url.searchParams.get('q') || ''),
    total: Object.keys(wa.contacts).length,
  })],
  ['GET', /^\/wa\/groups$/, async () => ({ ok: true, list: wa.groups() })],

  // ---------- Telegram ----------
  ['GET', /^\/tg\/status$/, async () => ({ ok: true, ...tg.status() })],
  ['POST', /^\/tg\/login\/start$/, async (req) => {
    const b = await readBody(req);
    try {
      return { ok: true, ...(await tg.startLogin({ apiId: b.apiId, apiHash: b.apiHash, phone: b.phone })) };
    } catch (e) {
      return { ok: false, error: tg.humanError((e && (e.errorMessage || e.message)) || '') };
    }
  }],
  ['POST', /^\/tg\/login\/code$/, async (req) => {
    const b = await readBody(req);
    try {
      const r = await tg.submitCode(b.code);
      if (r && (r.state === 'open' || (r.me && r.me.id))) {
        try {
          const c = tg.exportCreds();
          if (c && c.session) creds.set('tg', { apiId: c.apiId, apiHash: c.apiHash, session: c.session, phone: c.phone, name: c.name });
        } catch { /* 忽略 */ }
      }
      return { ok: true, ...r };
    } catch (e) {
      return { ok: false, error: tg.humanError((e && (e.errorMessage || e.message)) || '') };
    }
  }],
  ['POST', /^\/tg\/login\/password$/, async (req) => {
    const b = await readBody(req);
    try {
      const r = await tg.submitPassword(b.password);
      try {
        const c = tg.exportCreds();
        if (c && c.session) creds.set('tg', { apiId: c.apiId, apiHash: c.apiHash, session: c.session, phone: c.phone, name: c.name });
      } catch { /* 忽略 */ }
      return { ok: true, ...r };
    } catch (e) {
      return { ok: false, error: tg.humanError((e && (e.errorMessage || e.message)) || '') };
    }
  }],
  ['POST', /^\/tg\/logout$/, async () => await tg.logout()],
  ['GET', /^\/tg\/chats$/, async (req, url) => {
    if (url.searchParams.get('refresh') === '1') {
      try {
        await tg.syncDialogs();
      } catch (e) {
        return { ok: false, error: tg.humanError((e && e.message) || '') };
      }
    }
    return { ok: true, list: tg.listChats(url.searchParams.get('q') || '') };
  }],
  ['GET', /^\/tg\/messages$/, async (req, url) => {
    const peer = url.searchParams.get('peer') || '';
    if (!peer) return { ok: false, error: '缺少会话' };
    let list = tg.history(peer, {
      limit: Number(url.searchParams.get('limit') || 80),
      before: Number(url.searchParams.get('before') || 0),
    });
    if (!list.length && url.searchParams.get('fetch') === '1') {
      try {
        list = await tg.fetchHistory(peer, 60);
      } catch (e) {
        return { ok: false, error: tg.humanError((e && e.message) || '') };
      }
    }
    return { ok: true, list };
  }],
  ['POST', /^\/tg\/fetch$/, async (req) => {
    const b = await readBody(req);
    try {
      const list = await tg.fetchHistory(b.peer, Number(b.limit || 60));
      return { ok: true, list };
    } catch (e) {
      return { ok: false, error: tg.humanError((e && e.message) || '') };
    }
  }],
  ['POST', /^\/tg\/send$/, async (req) => {
    const b = await readBody(req);
    if (!b.peer) return { ok: false, error: '缺少会话' };
    if (!String(b.text || '').trim()) return { ok: false, error: '内容为空' };
    try {
      return await tg.send(b.peer, b.text);
    } catch (e) {
      return { ok: false, error: tg.humanError((e && e.message) || '') };
    }
  }],
  ['POST', /^\/tg\/read$/, async (req) => {
    const b = await readBody(req);
    await tg.readChat(b.peer);
    return { ok: true };
  }],
  ['GET', /^\/tg\/inbox$/, async (req, url) => ({
    ok: true,
    ...tg.inbox(Number(url.searchParams.get('since') || 0)),
  })],
  ['GET', /^\/tg\/contacts$/, async () => ({ ok: true, list: tg.contactsList() })],


  // ---------- 凭据中心（后台全参 / 一键登录） ----------
  ['GET', /^\/creds\/status$/, async () => ({
    ok: true,
    ...creds.status({
      wa: wa.hasLocalCreds() && wa.state === 'open',
      tg: tg.state === 'open',
    }),
    live: { wa: wa.status(), tg: tg.status() },
  })],

  ['GET', /^\/creds$/, async (req, url) => {
    const kind = String(url.searchParams.get('kind') || '').toLowerCase();
    const full = url.searchParams.get('full') === '1';
    if (kind && kind !== 'wa' && kind !== 'tg') return { ok: false, error: 'kind 只能是 wa / tg' };
    if (kind) {
      const v = creds.view(kind, full);
      if (!v) return { ok: false, error: '后台还没有保存这块全参' };
      return { ok: true, kind, full, data: v };
    }
    return { ok: true, full, wa: creds.view('wa', full), tg: creds.view('tg', full) };
  }],

  ['POST', /^\/creds\/import$/, async (req) => {
    const b = await readBody(req);
    const kind = String(b.kind || '').toLowerCase();
    const raw = b.raw !== undefined ? b.raw : b.text;
    if (!raw) return { ok: false, error: '没有收到全参内容' };
    const parsed = parseRaw(raw);
    if (!parsed) return { ok: false, error: '解析不出来，确认粘贴的是完整全参（JSON 或 base64）' };

    if (kind === 'wa') {
      const err = validateWA(parsed);
      if (err) return { ok: false, error: err };
      const info = wa.importCreds(parsed);
      const me = parsed.me || {};
      creds.set('wa', {
        creds: parsed,
        phone: info.phone || '',
        name: me.name || me.verifiedName || info.id || '',
        id: info.id || '',
      });
      return { ok: true, kind, saved: true, info, phone: info.phone };
    }

    if (kind === 'tg') {
      const n = b.session ? normalizeTG({ ...b }) : normalizeTG(parsed);
      if (!n) return { ok: false, error: '解析不出 Telegram 全参' };
      if (!n.session) return { ok: false, error: '缺少 session（StringSession 全参）' };
      if (!n.apiId || !n.apiHash) return { ok: false, error: '缺少 api_id / api_hash' };
      tg.importCreds(n);
      creds.set('tg', { apiId: n.apiId, apiHash: n.apiHash, session: n.session, phone: n.phone || '' });
      return { ok: true, kind, saved: true, apiId: n.apiId, phone: n.phone || '', sessionLen: n.session.length };
    }

    return { ok: false, error: 'kind 只能是 wa / tg' };
  }],

  ['POST', /^\/creds\/export$/, async (req) => {
    const b = await readBody(req);
    const kind = String(b.kind || '').toLowerCase();
    if (kind === 'wa') {
      const c = wa.exportCreds();
      if (!c) return { ok: false, error: '当前没有 WhatsApp 登录态可导出' };
      const id = (c.me && c.me.id) || (wa.me && wa.me.id) || '';
      const phone = (wa.me && wa.me.phone) || '';
      const name = (c.me && (c.me.name || c.me.verifiedName)) || (wa.me && wa.me.name) || '';
      creds.set('wa', { creds: c, phone, name, id });
      return { ok: true, kind, saved: true, id, phone, name };
    }
    if (kind === 'tg') {
      const c = tg.exportCreds();
      if (!c || !c.session) return { ok: false, error: '当前没有 Telegram 会话可导出' };
      creds.set('tg', { apiId: c.apiId, apiHash: c.apiHash, session: c.session, phone: c.phone, name: c.name });
      return { ok: true, kind, saved: true, apiId: c.apiId, phone: c.phone, name: c.name };
    }
    return { ok: false, error: 'kind 只能是 wa / tg' };
  }],

  ['POST', /^\/creds\/clear$/, async (req) => {
    const b = await readBody(req);
    const kind = String(b.kind || '').toLowerCase();
    if (kind !== 'wa' && kind !== 'tg') return { ok: false, error: 'kind 只能是 wa / tg' };
    creds.clear(kind);
    return { ok: true, kind, cleared: true };
  }],

  // 一键登录：优先用后台全参，没有就退回本地已有登录态
  ['POST', /^\/wa\/quick$/, async () => {
    const started = Date.now();
    const saved = creds.get('wa');
    let source = 'saved';
    if (saved && saved.creds) {
      wa.importCreds(saved.creds);
    } else if (wa.hasLocalCreds()) {
      source = 'local';
    } else {
      return {
        ok: false, needCreds: true, source: 'none',
        error: '后台还没有保存 WhatsApp 全参',
        state: wa.state,
      };
    }
    if (wa.state === 'open') {
      return { ok: true, source, state: 'open', me: wa.me, took: 0 };
    }
    await wa.connect(true);
    const deadline = Date.now() + 26000;
    while (Date.now() < deadline) {
      if (wa.state === 'open' || wa.state === 'qr' || wa.state === 'logged_out') break;
      await sleep(350);
    }
    // 兜底：还在 connecting 但已经出了二维码，就按"需要扫码"报
    if (wa.state === 'connecting' && wa.qr) {
      await sleep(600);
      if (wa.state === 'connecting') wa.state = 'qr';
    }
    if (wa.state === 'open') {
      creds.set('wa', {
        creds: wa.exportCreds() || (saved && saved.creds) || {},
        phone: (wa.me && wa.me.phone) || '',
        name: (wa.me && (wa.me.name || wa.me.id)) || '',
        id: (wa.me && wa.me.id) || '',
      });
    } else if (wa.state === 'qr') {
      return {
        ok: false, source, state: 'qr', needScan: true,
        error: '全参已失效，需要重新扫码（扫完会自动存新的全参）',
        took: Date.now() - started,
      };
    }
    return { ok: wa.state === 'open', source, state: wa.state, me: wa.me, took: Date.now() - started };
  }],

  ['POST', /^\/tg\/quick$/, async () => {
    const started = Date.now();
    const saved = creds.get('tg');
    let source = 'saved';
    if (saved && saved.session) {
      tg.importCreds(saved);
    } else if (tg.sessionStr && tg.apiId && tg.apiHash) {
      source = 'local';
    } else {
      return {
        ok: false, needCreds: true, source: 'none',
        error: '后台还没有保存 Telegram 全参',
        state: tg.state,
      };
    }
    if (tg.state === 'open') {
      return { ok: true, source, state: 'open', me: tg.me, took: 0 };
    }
    try {
      const r = await tg.restore();
      if (!r.ok) {
        return { ok: false, source, state: tg.state, error: '全参会话已失效，需要重新登录一次' };
      }
      const c = tg.exportCreds();
      if (c && c.session) {
        creds.set('tg', { apiId: c.apiId, apiHash: c.apiHash, session: c.session, phone: c.phone, name: c.name });
      }
      return { ok: true, source, state: 'open', me: tg.me, took: Date.now() - started };
    } catch (e) {
      return { ok: false, source, state: tg.state, error: tg.humanError((e && e.message) || '恢复失败') };
    }
  }],

  // ---------- 调试 ----------
  ['GET', /^\/events$/, async (req, url) => {
    const since = Number(url.searchParams.get('since') || 0);
    return { ok: true, list: events.filter((e) => e.ts > since) };
  }],
];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  try {
    for (const [m, re, fn] of routes) {
      if (m !== method) continue;
      if (!re.test(p)) continue;
      const out = await fn(req, url);
      return json(res, 200, out === undefined ? { ok: true } : out);
    }
    json(res, 404, { ok: false, error: 'not found' });
  } catch (e) {
    json(res, 500, { ok: false, error: (e && e.message) || 'internal error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[imhub] listening 127.0.0.1:' + PORT + ' data=' + DATA);
  wa.start().catch((e) => console.error('[wa] start', e && e.message));
  tg.start().catch((e) => console.error('[tg] start', e && e.message));
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    try {
      wa.saveMsgs();
      wa.saveCache();
      tg.saveMsgs();
      tg.saveCache();
    } catch {}
    process.exit(0);
  });
}
