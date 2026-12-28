import { getToken } from './api';

/** WhatsApp / Telegram 会话中枢（经 /dc/im 网关，带主面板会话校验） */
const BASE = '/dc/im';

async function request(path, { method = 'GET', data = null, query = null } = {}) {
  let url = BASE + path;
  if (query) {
    const q = new URLSearchParams(
      Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    if (q) url += (url.includes('?') ? '&' : '?') + q;
  }
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  if (data !== null && method !== 'GET') headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: data !== null && method !== 'GET' ? JSON.stringify(data) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error('网络异常，请检查连接');
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { throw new Error('接口返回异常 (' + res.status + ')'); }
  if (!res.ok) {
    const d = json && json.detail;
    const msg = Array.isArray(d) ? (d[0] && d[0].msg) || '请求被拒绝' : d || (json && json.message) || ('HTTP ' + res.status);
    throw new Error(msg);
  }
  return json;
}

export const im = {
  // 凭据中心（后台全参）
  credsStatus: () => request('/creds/status'),
  credsGet: (kind, full = false) => request('/creds', { query: { kind, full: full ? 1 : '' } }),
  credsImport: (kind, raw) => request('/creds/import', { method: 'POST', data: { kind, raw } }),
  credsExport: (kind) => request('/creds/export', { method: 'POST', data: { kind } }),
  credsClear: (kind) => request('/creds/clear', { method: 'POST', data: { kind } }),
  waQuick: () => request('/wa/quick', { method: 'POST', data: {} }),
  tgQuick: () => request('/tg/quick', { method: 'POST', data: {} }),

  // WhatsApp
  waStatus: () => request('/wa/status'),
  waConnect: (force = false) => request('/wa/connect', { method: 'POST', data: { force: !!force } }),
  waLogout: () => request('/wa/logout', { method: 'POST', data: {} }),
  waChats: (q = '') => request('/wa/chats', { query: { q } }),
  waMessages: (jid, limit = 80) => request('/wa/messages', { query: { jid, limit } }),
  waSend: (jid, text) => request('/wa/send', { method: 'POST', data: { jid, text } }),
  waInbox: (since) => request('/wa/inbox', { query: { since } }),
  waContacts: (q = '') => request('/wa/contacts', { query: { q } }),
  waGroups: () => request('/wa/groups'),

  // Telegram
  tgStatus: () => request('/tg/status'),
  tgLoginStart: (apiId, apiHash, phone) =>
    request('/tg/login/start', { method: 'POST', data: { apiId, apiHash, phone } }),
  tgLoginCode: (code) => request('/tg/login/code', { method: 'POST', data: { code } }),
  tgLoginPassword: (password) => request('/tg/login/password', { method: 'POST', data: { password } }),
  tgLogout: () => request('/tg/logout', { method: 'POST', data: {} }),
  tgChats: (q = '', refresh = false) => request('/tg/chats', { query: { q, refresh: refresh ? 1 : '' } }),
  tgMessages: (peer, limit = 80, fetchFirst = true) =>
    request('/tg/messages', { query: { peer, limit, fetch: fetchFirst ? 1 : '' } }),
  tgFetch: (peer, limit = 60) => request('/tg/fetch', { method: 'POST', data: { peer, limit } }),
  tgSend: (peer, text) => request('/tg/send', { method: 'POST', data: { peer, text } }),
  tgInbox: (since) => request('/tg/inbox', { query: { since } }),

  // 翻译
  langs: () => request('/langs'),
  translateBatch: (texts, target = 'zh-CN') =>
    request('/translate/batch', { method: 'POST', data: { texts, target } }),
};
