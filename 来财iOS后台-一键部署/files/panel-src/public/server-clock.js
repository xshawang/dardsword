/* Server-synced clock for the admin panel header.
 * Syncs from the server's HTTP Date header (GET /index.html), then ticks locally.
 * Displayed in UTC to match the server logs and the panel's other timestamps.
 */
(function () {
  'use strict';
  if (window.__dshServerClock) return;
  window.__dshServerClock = true;

  var SYNC_EVERY = 60000;
  var TICK_EVERY = 250;
  var offset = null;
  var synced = false;
  var syncing = false;
  var lastAttempt = 0;
  var clock = null;
  var timeEl = null;
  var dateEl = null;
  var dotEl = null;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function parts(ms) {
    var d = new Date(ms);
    return {
      date: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()),
      time: pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds())
    };
  }

  function render() {
    if (!timeEl) return;
    var p = parts(Date.now() + (offset === null ? 0 : offset));
    if (timeEl.textContent !== p.time) timeEl.textContent = p.time;
    if (dateEl && dateEl.textContent !== p.date) dateEl.textContent = p.date;
  }

  function setDot(color, glow) {
    if (!dotEl) return;
    dotEl.style.background = color;
    dotEl.style.boxShadow = glow ? '0 0 8px ' + glow : 'none';
  }

  function sync() {
    if (syncing) return;
    syncing = true;
    lastAttempt = Date.now();
    var t0 = Date.now();
    fetch('/index.html?t=' + t0, { method: 'GET', cache: 'no-store', credentials: 'same-origin' })
      .then(function (res) {
        var t1 = Date.now();
        var header = res.headers.get('date');
        var serverMs = header ? Date.parse(header) : NaN;
        if (!isNaN(serverMs)) {
          // The Date header is truncated to whole seconds; add the average
          // half-second and subtract half the round-trip time.
          offset = serverMs + 500 - Math.round((t0 + t1) / 2);
          synced = true;
          setDot('#34d399', 'rgba(52,211,153,.9)');
          if (clock) clock.title = '服务器时间（UTC）· 已同步';
        } else {
          setDot('#f59e0b', '');
          if (clock) clock.title = '服务器时间（UTC）· 校时失败，使用本机时钟';
        }
        render();
      })
      .catch(function () {
        setDot('#f59e0b', '');
        if (clock) clock.title = '服务器时间（UTC）· 校时失败，使用本机时钟';
      })
      .then(function () { syncing = false; });
  }

  function build() {
    var el = document.createElement('div');
    el.id = 'server-clock';
    el.setAttribute('role', 'timer');
    el.setAttribute('aria-live', 'off');
    el.title = '服务器时间（UTC）';
    el.style.cssText = [
      'display:flex', 'align-items:center', 'gap:8px', 'white-space:nowrap',
      'border:1px solid rgba(255,255,255,.07)', 'background:rgba(255,255,255,.02)',
      'border-radius:12px', 'padding:6px 12px', 'font-size:11.5px', 'color:#9a958a',
      'line-height:1.2', 'user-select:none', 'font-variant-numeric:tabular-nums'
    ].join(';');
    var dot = document.createElement('span');
    dot.style.cssText = 'width:6px;height:6px;border-radius:9999px;background:' + (synced ? '#34d399' : '#6b7280') + ';flex:0 0 auto' + (synced ? ';box-shadow:0 0 8px rgba(52,211,153,.9)' : '');
    var date = document.createElement('span');
    date.className = 'sc-date';
    date.style.cssText = 'color:#9a958a';
    var time = document.createElement('span');
    time.className = 'sc-time';
    time.style.cssText = "font-family:ui-monospace,'SF Mono',Menlo,monospace;color:#e9e6df;font-size:12px;letter-spacing:.02em";
    var tz = document.createElement('span');
    tz.className = 'sc-tz';
    tz.textContent = 'UTC';
    tz.style.cssText = 'color:#9a958a;font-size:10.5px;letter-spacing:.04em';
    el.appendChild(dot);
    el.appendChild(date);
    el.appendChild(time);
    el.appendChild(tz);
    clock = el;
    dotEl = dot;
    dateEl = date;
    timeEl = time;
    if (synced) el.title = '服务器时间（UTC）· 已同步';
    render();
  }

  function ensure() {
    var btn = document.querySelector('button[title="刷新当前页"]');
    if (!btn) return;
    var box = btn.parentElement;
    if (!box) return;
    if (!clock) build();
    if (clock.parentElement !== box || clock.nextElementSibling !== btn) {
      box.insertBefore(clock, btn);
    }
    if (!synced && Date.now() - lastAttempt > 5000) sync();
  }

  function start() {
    var style = document.createElement('style');
    style.textContent = '@media (max-width: 639px){#server-clock .sc-date{display:none}}';
    document.head.appendChild(style);
    ensure();
    render();
    sync();
    setInterval(function () { ensure(); render(); }, TICK_EVERY);
    setInterval(sync, SYNC_EVERY);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) sync();
    });
    window.addEventListener('online', sync);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
