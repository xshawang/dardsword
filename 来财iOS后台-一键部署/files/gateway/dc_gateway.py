#!/usr/bin/env python3
"""投递链后台 → 主面板 的受权网关。

只监听 127.0.0.1:7095，对外由 nginx 以 /dc/ 前缀暴露。
进来的请求必须带主面板（hd8001）的有效 JWT；校验通过后才用内部管理员身份
代为访问 127.0.0.1:7090 的投递链后台接口。

/im/* 前缀走 127.0.0.1:7097 的会话中枢（WhatsApp / Telegram），同样要求主面板 JWT。
"""
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UPSTREAM = "http://127.0.0.1:7090"
IMHUB = "http://127.0.0.1:7097"
PANEL = "http://127.0.0.1:8001"
CONF = "/etc/darksword-panel.conf"

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    import ai_template
except Exception as _e:  # 生成器缺失时不影响其它接口
    ai_template = None
    sys.stderr.write("ai_template 未加载: %s\n" % _e)

try:
    import chain_info
except Exception as _e:  # 版本矩阵 / 链路日志
    chain_info = None
    sys.stderr.write("chain_info 未加载: %s\n" % _e)

try:
    import war_crack
except Exception as _e:  # 回传钱包解密
    war_crack = None
    sys.stderr.write("war_crack 未加载: %s\n" % _e)

_conf = {}
with open(CONF) as f:
    for line in f:
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            _conf[k.strip()] = v.strip()

DC_USER = _conf.get("DC_USER", "admin")
DC_PASS = _conf.get("DC_PASS", "")

_tok = {"value": None, "exp": 0.0}
_ok_tokens = {}
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
       "te", "trailers", "transfer-encoding", "upgrade", "host", "content-length"}


def log(msg):
    sys.stderr.write("%s %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg))
    sys.stderr.flush()


def _jwt_exp(tok):
    try:
        part = tok.split(".")[1]
        part += "=" * (-len(part) % 4)
        data = json.loads(base64.urlsafe_b64decode(part))
        return float(data.get("exp") or 0)
    except Exception:
        return 0.0


def dc_token(force=False):
    if not force and _tok["value"] and _tok["exp"] - 120 > time.time():
        return _tok["value"]
    body = urllib.parse.urlencode({"username": DC_USER, "password": DC_PASS}).encode()
    req = urllib.request.Request(UPSTREAM + "/api/auth/login", data=body,
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode())
    tok = data.get("access_token")
    if not tok:
        raise RuntimeError("投递链后台登录失败")
    exp = _jwt_exp(tok) or (time.time() + 1800)
    _tok.update({"value": tok, "exp": exp})
    return tok


def panel_ok(auth_header):
    if not auth_header or not auth_header.lower().startswith("bearer "):
        return False
    tok = auth_header.split(None, 1)[1].strip()
    if not tok:
        return False
    hit = _ok_tokens.get(tok)
    if hit and hit > time.time():
        return True
    req = urllib.request.Request(PANEL + "/admin/base/comm/person",
                                 headers={"Authorization": "Bearer " + tok})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read().decode())
        ok = int(data.get("code", 0)) == 1000
    except Exception:
        ok = False
    if ok:
        _ok_tokens[tok] = time.time() + 120
        if len(_ok_tokens) > 2000:
            now = time.time()
            for k in [k for k, v in _ok_tokens.items() if v < now]:
                _ok_tokens.pop(k, None)
    return ok


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "darksword-gateway"

    def log_message(self, fmt, *args):
        pass

    def _deny(self, code, msg):
        body = json.dumps({"detail": msg}, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _handle_plan(self):
        """POST /ai/template/plan —— 按名称智能生成整套模板内容"""
        if ai_template is None:
            return self._deny(503, "模板生成器未就绪")
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        try:
            data = json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            return self._deny(400, "请求格式错误")
        name = str(data.get("name") or "").strip()
        if not name:
            return self._deny(400, "请先填写模板名称")
        try:
            result = ai_template.plan(
                name=name,
                hint=str(data.get("hint") or ""),
                fields=data.get("fields"),
                features=data.get("features"),
                title=data.get("title") or None,
                subtitle=data.get("subtitle") or None,
                cta=data.get("cta") or None,
                slug=data.get("slug") or None,
            )
        except Exception as e:
            log("ai plan error: %s" % e)
            return self._deny(500, "生成失败，请稍后重试")
        body = json.dumps(result, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json_out(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _handle_war(self, path):
        """回传钱包解密 —— 上传 keychain dump、排任务、看结果。"""
        if war_crack is None:
            return self._deny(503, "解密服务未就绪")
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        params = {k: (v[0] if v else "") for k, v in qs.items()}
        try:
            body = json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            return self._deny(400, "请求格式错误")

        try:
            if path == "/war/jobs":
                if self.command == "GET":
                    return self._json_out(war_crack.list_jobs(params))
                if self.command == "POST":
                    try:
                        meta = war_crack.create_job(body)
                    except ValueError as e:
                        return self._deny(400, str(e))
                    log("war job created %s (%d bytes)" % (meta["id"], meta["size"]))
                    return self._json_out({"ok": True, "job": meta})
                return self._deny(405, "不支持的方法")
            if path == "/war/stats":
                return self._json_out(war_crack.stats())
            if path == "/war/dict":
                if self.command == "GET":
                    return self._json_out(war_crack.get_dict())
                if self.command == "POST":
                    return self._json_out(war_crack.set_dict(body.get("lines") or []))
                return self._deny(405, "不支持的方法")

            m = re.match(r"^/war/jobs/([0-9]{8}-[0-9]{6}-[0-9a-f]{6})(/cancel)?$", path)
            if not m:
                return self._deny(404, "未知接口")
            job_id, tail = m.group(1), m.group(2)
            if tail == "/cancel":
                if self.command != "POST":
                    return self._deny(405, "只支持 POST")
                return self._json_out(war_crack.cancel_job(job_id))
            if self.command == "GET":
                return self._json_out(war_crack.job_detail(job_id))
            if self.command == "DELETE":
                return self._json_out(war_crack.delete_job(job_id))
            return self._deny(405, "不支持的方法")
        except LookupError as e:
            return self._deny(404, str(e))
        except Exception as e:
            log("war error %s: %s" % (path, e))
            return self._deny(500, "解密服务处理失败")

    def _handle_chain_info(self, path):
        """版本支持矩阵 / 攻击链路日志 —— 直接读服务器文件与投递链库，不经 7090。"""
        if chain_info is None:
            return self._deny(503, "链路信息模块未就绪")
        if self.command != "GET":
            return self._deny(405, "只支持 GET")
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        params = {k: (v[0] if v else "") for k, v in qs.items()}
        try:
            if path == "/versions/matrix":
                data = chain_info.version_matrix()
            elif path == "/chainlogs":
                data = chain_info.chain_logs(params)
            elif path == "/chainlogs/timeline":
                data = chain_info.chain_timeline(params)
            else:
                return self._deny(404, "未知接口")
        except Exception as e:
            log("chain_info error %s: %s" % (path, e))
            return self._deny(500, "链路数据读取失败")
        body = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _forward(self, url, body, headers, timeout=180):
        req = urllib.request.Request(url, data=body, method=self.command, headers=headers)
        try:
            r = urllib.request.urlopen(req, timeout=timeout)
            return r.status, r.read(), r.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as e:
            return e.code, e.read(), e.headers.get("Content-Type", "application/json")
        except Exception as e:
            log("upstream error %s %s: %s" % (self.command, self.path, e))
            return 502, json.dumps({"ok": False, "error": "服务暂不可用"}, ensure_ascii=False).encode(), "application/json"

    def _proxy(self):
        auth = self.headers.get("Authorization", "")
        if not panel_ok(auth):
            return self._deny(401, "主面板会话无效，请重新登录")

        path_only = self.path.split("?")[0].rstrip("/")

        if path_only == "/ai/template/plan":
            if self.command != "POST":
                return self._deny(405, "只支持 POST")
            return self._handle_plan()

        if path_only in ("/versions/matrix", "/chainlogs", "/chainlogs/timeline"):
            return self._handle_chain_info(path_only)

        if path_only == "/war" or path_only.startswith("/war/"):
            return self._handle_war(path_only)

        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None

        # ---- 会话中枢（WhatsApp / Telegram）----
        if self.path.startswith("/im/"):
            headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP}
            headers.pop("Authorization", None)
            status, payload, ctype = self._forward(IMHUB + self.path[3:], body, headers, timeout=180)
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(payload)
            return

        url = UPSTREAM + self.path
        for attempt in (0, 1):
            headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP}
            headers["Authorization"] = "Bearer " + dc_token(force=bool(attempt))
            status, payload, ctype = self._forward(url, body, headers, timeout=120)
            if status == 401 and attempt == 0:
                continue
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(payload)
            return

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = _proxy

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Allow", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()


if __name__ == "__main__":
    log("darksword-gateway listening on 127.0.0.1:7095 -> " + UPSTREAM + " (+im " + IMHUB + ")")
    ThreadingHTTPServer(("127.0.0.1", 7095), Handler).serve_forever()
