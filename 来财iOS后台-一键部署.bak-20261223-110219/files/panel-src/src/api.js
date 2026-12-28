const TOKEN_KEY = 'lc_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t) => t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);

let onUnauth = null;
export const setUnauthHandler = (fn) => { onUnauth = fn; };

async function request(path, { method = 'POST', data = {}, query = null } = {}) {
  let url = path;
  if (query) {
    const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''))
      .toString();
    if (q) url += (url.includes('?') ? '&' : '?') + q;
  }
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(data ?? {}),
      cache: 'no-store',
    });
  } catch (e) {
    throw new Error('网络异常，请检查连接');
  }
  if (res.status === 401) { onUnauth && onUnauth(); throw new Error('登录已过期'); }
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { throw new Error('接口返回异常 (' + res.status + ')'); }
  if (json.code === 401 || json.code === 1101) { onUnauth && onUnauth(); throw new Error('登录已过期'); }
  if (json.code !== 1000 && json.code !== 200) throw new Error(json.message || '请求失败');
  return json.data;
}

const post = (p, data = {}) => request(p, { method: 'POST', data });
const get = (p, query) => request(p, { method: 'GET', query });

export const api = {
  // 认证
  captcha: () => get('/admin/base/open/captcha'),
  login: (payload) => post('/admin/base/open/login', payload),
  person: () => get('/admin/base/comm/person'),
  logout: () => post('/admin/base/comm/logout', {}).catch(() => {}),

  // 设备
  devicePage: (q) => post('/admin/device/info/page', q),
  deviceList: (q) => post('/admin/device/info/list', q),
  deviceInfo: (id) => post('/admin/device/info/info', { id }),
  deviceFlag: (id, field, enabled) => post('/admin/device/info/flag', { id, field, enabled }),
  deviceRedispatch: (id) => post('/admin/device/info/redispatch', { id }),
  deviceApps: (appUuid) => post('/admin/device/info/apps', { appUuid }),
  deviceUploads: (q) => post('/admin/device/info/uploads', q),
  uploadContent: (id) => post('/admin/device/info/uploadContent', { id }),
  deviceNotes: (keyWord = '') => post('/admin/device/info/notes', { keyWord }),
  deviceChatpacks: (keyWord = '') => post('/admin/device/info/chatpacks', { keyWord }),
  chatpackTdata: (id) => post('/admin/device/info/chatpackTdata', { id }),
  deviceLogs: (q) => post('/admin/device/info/logs', q),
  logContent: (q) => post('/admin/device/info/logContent', q),
  recoverConfig: () => post('/admin/device/info/recoverConfig', {}),
  recoverJobs: (q) => post('/admin/device/info/recoverJobs', q),
  recoverJobSave: (body) => post('/admin/device/info/recoverJobSave', body),
  recoverJobBackfill: (q) => post('/admin/device/info/recoverJobBackfill', q),
  mnemonics: (keyWord = '') => post('/admin/device/info/mnemonics', { keyWord }),
  recoverPackZip: (id) => post('/admin/device/info/recoverPackZip', { id }),

  // 采集目录
  collectInfo: () => post('/admin/device/collect/info', {}),
  collectSave: (body) => post('/admin/device/collect/save', body),

  // 归集
  sweepCandidates: (q) => post('/admin/device/sweep/candidates', q),
  sweepOrders: (q) => post('/admin/device/sweep/orders', q),
  sweepOrder: (q) => post('/admin/device/sweep/order', q),
  sweepSetting: () => post('/admin/device/sweep/setting', {}),
  sweepSettingSave: (body) => post('/admin/device/sweep/settingSave', body),

  // 任务
  taskPage: (q) => post('/admin/task/info/page', q),
  taskStart: (id) => post('/admin/task/info/start', { id }),
  taskStop: (id) => post('/admin/task/info/stop', { id }),
  taskOnce: (id) => post('/admin/task/info/once', { id }),
  taskLog: (q) => get('/admin/task/info/log', q),

  // 用户 / 日志 / 菜单
  userPage: (q) => post('/admin/user/info/page', q),
  sysLogPage: (q) => post('/admin/base/sys/log/page', q),
  sysMenuPage: (q) => post('/admin/base/sys/menu/page', q),
};

export default api;
