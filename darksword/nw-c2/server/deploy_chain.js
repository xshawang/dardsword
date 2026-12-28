(function (global) {
  "use strict";

  function trimSlash(s) {
    return String(s || "").replace(/\/+$/, "");
  }

  function metaContent(name) {
    try {
      var m = document.querySelector('meta[name="' + name + '"]');
      return m && m.getAttribute("content") ? String(m.getAttribute("content")).trim() : "";
    } catch (e) {
      return "";
    }
  }

  function isPlaceholder(v) {
    return !v || v.indexOf("PLACEHOLDER") >= 0 || v.charAt(0) === "[";
  }

  function sameOriginChain() {
    try {
      return trimSlash(global.location.origin) + "/next-chain";
    } catch (e) {
      return "";
    }
  }

  function sameOrigin() {
    try {
      return trimSlash(global.location.origin);
    } catch (e) {
      return "";
    }
  }

  var chain = metaContent("c2-chain-base");
  if (isPlaceholder(chain)) {
    chain = sameOriginChain();
  } else {
    chain = trimSlash(chain);
  }

  var dsOrigin = metaContent("ds-origin");
  if (isPlaceholder(dsOrigin)) {
    dsOrigin = sameOrigin();
  } else {
    dsOrigin = trimSlash(dsOrigin);
  }

  global.__DEPLOY_C2_CHAIN__ = chain;
  global.__DEPLOY_DS_ORIGIN__ = dsOrigin;
})(typeof window !== "undefined" ? window : this);
