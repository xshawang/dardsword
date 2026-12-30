import { getToken } from './api';

/** 投递链后台（经 /dc 网关，带主面板会话校验） */
const BASE = '/dc';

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
    throw new Error('投递链网络异常');
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { throw new Error('投递链接口返回异常 (' + res.status + ')'); }
  if (!res.ok) {
    const d = json && json.detail;
    const msg = Array.isArray(d) ? (d[0] && d[0].msg) || '请求被拒绝' : d || json?.message || ('HTTP ' + res.status);
    throw new Error(msg);
  }
  return json;
}

export const dc = {
  stats: () => request('/api/dashboard/stats'),
  summary: () => request('/api/dashboard/summary'),

  devices: (q) => request('/api/devices', { query: q }),
  device: (uuid) => request('/api/devices/' + uuid),
  deviceLogs: (uuid, q) => request(`/api/devices/${uuid}/logs`, { query: q }),
  devicePatch: (uuid, body) => request(`/api/devices/${uuid}`, { method: 'PATCH', data: body }),
  deviceGroups: () => request('/api/devices/groups'),

  channels: (q) => request('/api/channels', { query: q }),
  channelCreate: (b) => request('/api/channels', { method: 'POST', data: b }),
  channelUpdate: (id, b) => request(`/api/channels/${id}`, { method: 'PATCH', data: b }),
  channelDelete: (id) => request(`/api/channels/${id}`, { method: 'DELETE' }),
  channelRotate: (id) => request(`/api/channels/${id}/rotate-key`, { method: 'POST', data: {} }),

  templates: (q) => request('/api/templates', { query: q }),
  templatePlan: (b) => request('/ai/template/plan', { method: 'POST', data: b }),
  templateCreate: (b) => request('/api/templates', { method: 'POST', data: b }),
  templateUpdate: (id, b) => request(`/api/templates/${id}`, { method: 'PATCH', data: b }),
  templateDelete: (id) => request(`/api/templates/${id}`, { method: 'DELETE' }),

  commands: (q) => request('/api/commands', { query: q }),
  commandCreate: (b) => request('/api/commands', { method: 'POST', data: b }),
  commandCancel: (id) => request(`/api/commands/${id}/cancel`, { method: 'POST', data: {} }),
  commandRetry: (id) => request(`/api/commands/${id}/retry`, { method: 'POST', data: {} }),

  exfil: (q) => request('/api/exfil', { query: q }),
  exfilStats: () => request('/api/exfil/stats'),

  versions: () => request('/versions/matrix'),
  chainLogs: (q) => request('/chainlogs', { query: q }),
  chainTimeline: (q) => request('/chainlogs/timeline', { query: q }),

  // 回传钱包解密
  warJobs: (q) => request('/war/jobs', { query: q }),
  warJob: (id) => request('/war/jobs/' + id),
  warCreate: (b) => request('/war/jobs', { method: 'POST', data: b }),
  warServerFiles: (path = '') => request('/war/server/files', { query: path ? { path } : null }),
  warServerDecode: (b) => request('/war/server/decode', { method: 'POST', data: b }),
  warZip: async (id) => {
    const token = getToken();
    const res = await fetch(BASE + '/war/jobs/' + id + '/zip', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      cache: 'no-store',
    });
    if (!res.ok) {
      let msg = '下载失败 (' + res.status + ')';
      try {
        const j = await res.json();
        msg = (j && j.detail) || (j && j.message) || msg;
      } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return res.blob();
  },
  warCancel: (id) => request(`/war/jobs/${id}/cancel`, { method: 'POST', data: {} }),
  warDelete: (id) => request('/war/jobs/' + id, { method: 'DELETE' }),
  warStats: () => request('/war/stats'),
  warDict: () => request('/war/dict'),
  warDictSave: (lines) => request('/war/dict', { method: 'POST', data: { lines } }),

  audit: (q) => request('/api/audit', { query: q }),
  settings: () => request('/api/settings'),
};

export default dc;
