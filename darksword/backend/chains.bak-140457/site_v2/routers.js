(function () {
  var ua = navigator.userAgent;

  function getIOSVersion() {
    function pad(s) { return s.length === 1 ? '0' + s : s; }
    var u = ua.match(/Version\/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!u && /^Mozilla\/5\.0 /.test(ua)) u = ua.match(/iOS\/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!u && /iPhone OS \d+_\d+/.test(ua)) u = ua.match(/iPhone OS (\d+)_(\d+)(?:_(\d+))?/);
    if (!u) return 0;
    return parseInt(pad(u[1]) + pad(u[2]) + (u[3] ? pad(u[3]) : '00'), 10);
  }

  var ver = getIOSVersion();

  function go(src) {
    try { location.replace(src + '?' + Date.now()); }
    catch (e) {
      var s = document.createElement('script');
      s.src = src + '?' + Date.now();
      document.head.appendChild(s);
    }
  }

  if (ver >= 260000) {
    // iOS 26.x -> 26.5 band (rce_worker_26.5)
    go('expires_26.html');
  } else if (ver >= 180400) {
    // iOS 18.4 - 18.7.2 -> 18.x band
    go('expires.html');
  } else {
    // iOS <= 18.3 -> legacy coruna chain (13.0 - 17.2.1)
    go('legacy.html');
  }
})();
