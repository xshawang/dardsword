#!/usr/bin/env python3
"""投递链元信息模块：版本支持矩阵 + 攻击链路日志聚合。

被 dc_gateway.py 加载，只监听 127.0.0.1，且已通过主面板 JWT 校验。
所有数据都从服务器真实文件 / SQLite 读取并现场计算，不做任何估算或硬编码结果。

- version_matrix()  扫描 chains/ 下真实的 Stage1/Stage2/Stage3 文件，解析文件名里的
                    版本区间，按 platform_module.js 的 versionOffsetTable 仿真出
                    「设备实际会拿到哪个 Stage2」，三者对照得出每个区间的真实状态。
- chain_logs()      聚合 device_exploit_logs（浏览器端阶段遥测）+ logs（请求级）。
"""
import json
import os
import re
import sqlite3
import time
from datetime import datetime
from pathlib import Path

BACKEND = Path(os.getenv("DARKSWORD_BACKEND") or "/opt/darksword/backend")
CHAINS = BACKEND / "chains"
PAYLOADS = BACKEND / "payloads" / "native"
DB_PATH = BACKEND / "darksword.db"
DB_PY = BACKEND / "app" / "database.py"
DEVICE_LOG_DIR = BACKEND / "logs" / "devices"

STAGE_RE = re.compile(r"^Stage([123])_([\d.]+)_([\d.xX]+)_([A-Za-z0-9_]+)\.js$")

# platform_module.js::versionOffsetTable（PSNMWj 段）的真实顺序：minVersion 高 -> 低。
# 设备 iOSVersion >= 第一条 minVersion 的直接命中，否则逐条向下直到命中。
# 这是「设备实际会走哪条 Stage2」的唯一判据。
ROUTE_TABLE = [
    (170000, "wF8NpI", "Stage2_17.0_17.2.1_seedbell"),
    (160600, "LJ1EuL", "Stage2_16.6_16.7.12_seedbell"),
    (160300, "CpDW_T", "Stage2_16.3_16.5.1_seedbell"),
    (150000, "IqxL92", "Stage2_15.0_16.2_breezy15"),
    (0,      "default", "Stage2_13.0_14.x_breezy"),
]

PHASES = ["BOOT", "STAGE1", "STAGE2", "STAGE3", "PAC", "LOADER", "C2", "EXPLOIT", "PAYLOAD", "FETCH", "REPORT"]


# ─────────────────────────── 基础工具 ───────────────────────────
def _vkey(s):
    """'17.2.1' -> 170201 ; '14.x' -> (140000, False) 用 loose 标记"""
    if not s:
        return None
    s = str(s).strip().lower()
    loose = "x" in s
    parts = [p for p in re.split(r"[._]", s) if p]
    nums = []
    for p in parts:
        if p == "x":
            break
        try:
            nums.append(int(p))
        except ValueError:
            break
    if not nums:
        return None
    major = nums[0]
    minor = nums[1] if len(nums) > 1 else 0
    patch = nums[2] if len(nums) > 2 else 0
    # platform_module 用 major*10000 + minor*100 + patch 比较
    val = major * 10000 + minor * 100 + patch
    return (val, loose)


def _fmt_vkey(v):
    if v is None:
        return "?"
    major = v // 10000
    minor = (v % 10000) // 100
    patch = v % 100
    return "%d.%d%s" % (major, minor, (".%d" % patch) if patch else "")


def _db():
    con = sqlite3.connect("file:%s?mode=ro" % DB_PATH, uri=True, timeout=5)
    con.row_factory = sqlite3.Row
    return con


def _head(path, n=1400):
    try:
        with open(path, "rb") as f:
            return f.read(n).decode("utf-8", "ignore")
    except Exception:
        return ""


def _iso(ts):
    try:
        return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ts))
    except Exception:
        return ""


# ─────────────────────────── 版本矩阵 ───────────────────────────
def _scan_stage_files():
    """扫描 chains/ 下所有 Stage1/2/3 文件，解析版本区间、大小、是否桩。"""
    out = []
    if not CHAINS.exists():
        return out
    for p in sorted(CHAINS.rglob("*.js")):
        if not p.is_file():
            continue
        name = p.name
        if "Stage" not in name:          # 只看 Stage1/2/3 链文件，core/platform 等模块跳过
            continue
        m = STAGE_RE.match(name)
        rel = str(p.relative_to(CHAINS))
        try:
            size = p.stat().st_size
            mtime = p.stat().st_mtime
        except OSError:
            continue
        head = _head(p)
        stub = ("STUB" in head.upper()[:600]) or size < 3000
        sm = re.search(r"Stage([123])_", name)  # 兼容 Stage3_VariantA.js / xxx__Stage3_VariantB.js 这类不带区间或带来源前缀的
        rec = {
            "name": name,
            "stage": int(sm.group(1)) if sm else None,
            "rel": rel,
            "dir": str(p.parent.relative_to(CHAINS)),
            "size": size,
            "mtime": _iso(mtime),
            "stub": stub,
            "low": None,
            "high": None,
            "loose_high": False,
            "codename": None,
            "range": None,
        }
        if m:
            lo = _vkey(m.group(2))
            hi = _vkey(m.group(3))
            rec["low"] = lo[0] if lo else None
            rec["high"] = hi[0] if hi else None
            rec["loose_high"] = bool(hi and hi[1])
            rec["codename"] = m.group(4)
            rec["range"] = "%s – %s" % (m.group(2), m.group(3))
        out.append(rec)
    return out


def _route_for(ver_val):
    """仿真 versionOffsetTable：返回 (flag, stage2 文件名)。"""
    for min_v, flag, stage2 in ROUTE_TABLE:
        if ver_val >= min_v:
            return flag, stage2
    return "default", "Stage2_13.0_14.x_breezy"


def _read_minmax():
    """从 app/database.py 读真实的 MIN_SUPPORTED_IOS / MAX_SUPPORTED_IOS。"""
    txt = _head(DB_PY, 60000)
    lo = re.search(r'MIN_SUPPORTED_IOS\s*=\s*["\']([\d.]+)["\']', txt)
    hi = re.search(r'MAX_SUPPORTED_IOS\s*=\s*["\']([\d.]+)["\']', txt)
    return (lo.group(1) if lo else None, hi.group(1) if hi else None)


def _payload_stats():
    st = {"total": 0, "bytes": 0, "dylib": 0, "bin": 0, "other": 0, "items": []}
    if not PAYLOADS.exists():
        return st
    for p in sorted(PAYLOADS.iterdir()):
        if not p.is_file():
            continue
        try:
            size = p.stat().st_size
        except OSError:
            continue
        ext = p.suffix.lower()
        st["total"] += 1
        st["bytes"] += size
        if ext == ".dylib":
            st["dylib"] += 1
        elif ext == ".bin":
            st["bin"] += 1
        else:
            st["other"] += 1
        st["items"].append({"name": p.name, "size": size, "ext": ext})
    st["items"].sort(key=lambda x: -x["size"])
    return st


def _chain_dirs(stage_files):
    """按目录汇总：文件数 / 体积 / 最近修改。"""
    dirs = {}
    for f in stage_files:
        d = f["dir"]
        e = dirs.setdefault(d, {"dir": d, "files": 0, "bytes": 0, "mtime": "", "stub": 0, "names": []})
        e["files"] += 1
        e["bytes"] += f["size"]
        e["names"].append(f["name"])
        if f["stub"]:
            e["stub"] += 1
        if f["mtime"] > e["mtime"]:
            e["mtime"] = f["mtime"]
    root = CHAINS
    for extra in ("core", "common", "zk", "zk/B9", "zk/C10", "zk/nextchain", "zk/xenith16"):
        p = root / extra
        if not p.is_dir():
            continue
        e = dirs.setdefault(extra, {"dir": extra, "files": 0, "bytes": 0, "mtime": "", "stub": 0, "names": []})
        try:
            for f in p.iterdir():
                if f.is_file():
                    e["files"] += 1
                    try:
                        e["bytes"] += f.stat().st_size
                        mt = _iso(f.stat().st_mtime)
                        if mt > e["mtime"]:
                            e["mtime"] = mt
                    except OSError:
                        pass
        except OSError:
            pass
    return sorted(dirs.values(), key=lambda x: x["dir"])


def _device_stats():
    st = {"total": 0, "controlled": 0, "by_version": [], "by_level": [], "by_status": []}
    try:
        con = _db()
    except Exception:
        return st
    try:
        st["total"] = con.execute("select count(*) from devices").fetchone()[0]
        try:
            st["controlled"] = con.execute(
                "select count(*) from devices where status in ('controlled','pwned','jailbroken')"
            ).fetchone()[0]
        except Exception:
            pass
        for r in con.execute(
            "select coalesce(os_version,'未知') v, coalesce(compatible_level,'未判定') lvl, count(*) c "
            "from devices group by 1,2 order by c desc"
        ):
            item = {"version": r["v"], "level": r["lvl"], "count": r["c"]}
            st["by_version"].append(item)
        for r in con.execute(
            "select coalesce(compatible_level,'未判定') lvl, count(*) c from devices group by 1 order by c desc"
        ):
            st["by_level"].append({"level": r["lvl"], "count": r["c"]})
        for r in con.execute(
            "select coalesce(exploit_status,'未知') s, count(*) c from devices group by 1 order by c desc"
        ):
            st["by_status"].append({"status": r["s"], "count": r["c"]})
    except Exception:
        pass
    finally:
        con.close()
    return st


def version_matrix():
    stage_files = _scan_stage_files()
    min_s, max_s = _read_minmax()
    min_v = _vkey(min_s)[0] if min_s else None
    max_v = _vkey(max_s)[0] if max_s else None

    by_stem = {f["name"][:-3] if f["name"].endswith(".js") else f["name"]: f for f in stage_files}
    stage1 = [f for f in stage_files if f["stage"] == 1 and f["low"] is not None]
    stage1.sort(key=lambda f: f["low"])

    rows = []
    for f in stage1:
        low, high = f["low"], f["high"]
        # 区间内路由可能切换（如 Stage1 覆盖 16.2–16.5.1，但 Stage2 在 16.3 换实现），
        # 枚举区间内所有 ROUTE_TABLE 断点，逐段仿真，主路由取区间起点。
        breakers = sorted({mv for mv, _f, _s in ROUTE_TABLE if low < mv <= (high if high is not None else low)})
        route_points = [low] + breakers
        routes = []
        for rp in route_points:
            fg, s2n = _route_for(rp)
            rec = by_stem.get(s2n)
            routes.append({
                "at": _fmt_vkey(rp),
                "flag": fg,
                "stage2": _detail(rec) if rec else None,
                "stage2_name": s2n,
            })
        probe = low
        flag, routed = _route_for(probe)
        routed_rec = by_stem.get(routed)
        # 与区间同名 codename 的 Stage2（该版本的「应有」实现）
        cands = []
        for g in stage_files:
            if g["stage"] != 2 or g["low"] is None:
                continue
            hi = g["high"] if g["high"] is not None else g["low"]
            if g["low"] <= probe <= hi:
                cands.append(g)
        # 同一版本可能被多个 Stage2 区间覆盖（如 16.2 同时落在 breezy15 上界与
        # terrorbird 区间起点），取起始版本最高、即最具体的那个
        want = max(cands, key=lambda g: g["low"]) if cands else None
        in_range = True
        if min_v is not None and probe < min_v:
            in_range = False
        if max_v is not None and probe > max_v:
            in_range = False

        if f["stub"]:
            state = "stub"
        elif want is None:
            state = "no_stage2"
        elif want["stub"]:
            state = "stub"
        elif not in_range:
            state = "out_of_range"
        else:
            state = "ready"

        match = bool(want and routed_rec and want["name"] == routed_rec["name"])
        rows.append({
            "range": f["range"],
            "low": _fmt_vkey(low),
            "high": _fmt_vkey(high) if high is not None else "?",
            "loose_high": f["loose_high"],
            "codename": f["codename"],
            "stage1": _detail(f),
            "stage2_want": _detail(want) if want else None,
            "stage2_routed": _detail(routed_rec) if routed_rec else None,
            "route_flag": flag,
            "route_match": match,
            "route_count": len(routes),
            "routes": routes,
            "state": state,
            "in_supported_range": in_range,
        })

    # 覆盖空洞：相邻区间之间没接上的地方
    gaps = []
    for i in range(len(rows) - 1):
        a_hi = rows[i]["stage1"]["high_v"]
        b_lo = rows[i + 1]["stage1"]["low_v"]
        if a_hi is None or b_lo is None or b_lo <= a_hi:
            continue
        a_major, a_minor = a_hi // 10000, (a_hi % 10000) // 100
        b_major, b_minor = b_lo // 10000, (b_lo % 10000) // 100
        # 同一主版本、小版本号正好 +1 = 正常衔接口径（如 15.1.1 -> 15.2），不算断档
        if a_major == b_major and b_minor == a_minor + 1:
            continue
        gaps.append({"from": _fmt_vkey(a_hi), "to": _fmt_vkey(b_lo),
                     "after": rows[i]["range"], "before": rows[i + 1]["range"],
                     "kind": "version_numbering" if b_major - a_major >= 2 else "missing"})

    payloads = _payload_stats()
    zk = []
    zkdir = CHAINS / "zk"
    if zkdir.is_dir():
        for p in sorted(zkdir.iterdir()):
            if p.is_dir():
                files = [x for x in p.iterdir() if x.is_file()]
                zk.append({
                    "name": p.name,
                    "files": len(files),
                    "bytes": sum(x.stat().st_size for x in files if x.is_file()),
                    "entry": next((x.name for x in files if x.name.endswith((".js", ".html"))), ""),
                })

    return {
        "ok": True,
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "supported_range": {"min": min_s, "max": max_s,
                            "source": "app/database.py",
                            "note": "后端 compute_compatible_level 的判定区间"},
        "rows": rows,
        "gaps": gaps,
        "dirs": _chain_dirs(stage_files),
        "stage3": [_detail(x) for x in stage_files if x["stage"] == 3],
        "zk_chains": zk,
        "payloads": {k: v for k, v in payloads.items() if k != "items"},
        "payload_top": payloads["items"][:12],
        "devices": _device_stats(),
        "summary": {
            "ranges": len(rows),
            "ready": len([r for r in rows if r["state"] == "ready"]),
            "stub": len([r for r in rows if r["state"] == "stub"]),
            "out_of_range": len([r for r in rows if r["state"] == "out_of_range"]),
            "route_mismatch": len([r for r in rows if not r["route_match"]]),
            "gaps": len(gaps),
        },
    }


def _detail(f):
    if not f:
        return None
    return {
        "name": f["name"],
        "dir": f["dir"],
        "range": f.get("range"),
        "size": f["size"],
        "size_text": _size_text(f["size"]),
        "mtime": f["mtime"],
        "stub": f["stub"],
        "codename": f["codename"],
        "low_v": f["low"],
        "high_v": f["high"],
    }


def _size_text(n):
    n = int(n or 0)
    if n >= 1048576:
        return "%.1f MB" % (n / 1048576.0)
    if n >= 1024:
        return "%.1f KB" % (n / 1024.0)
    return "%d B" % n


# ─────────────────────────── 链路日志 ───────────────────────────
def chain_logs(params):
    params = params or {}
    page = max(1, _int(params.get("page"), 1))
    size = min(500, max(5, _int(params.get("page_size"), 50)))
    dev = (params.get("device_uuid") or "").strip()
    phase = (params.get("phase") or "").strip().upper()
    level = (params.get("level") or "").strip().lower()
    q = (params.get("q") or "").strip()

    where, args = [], []
    if dev:
        where.append("device_uuid = ?")
        args.append(dev)
    if phase:
        where.append("upper(coalesce(phase,'')) = ?")
        args.append(phase)
    if level:
        where.append("lower(coalesce(level,'')) = ?")
        args.append(level)
    if q:
        where.append("coalesce(message,'') like ?")
        args.append("%" + q + "%")
    wsql = (" where " + " and ".join(where)) if where else ""

    out = {"ok": True, "page": page, "page_size": size, "items": [], "total": 0,
           "stats": {}, "phases": [], "devices": [], "http": []}
    try:
        con = _db()
    except Exception as e:
        return {"ok": False, "error": "日志库读取失败: %s" % e}

    try:
        out["total"] = con.execute("select count(*) from device_exploit_logs" + wsql, args).fetchone()[0]
        rows = con.execute(
            "select id, device_uuid, timestamp, level, phase, message, tags_json, extra_json, source_ip "
            "from device_exploit_logs" + wsql + " order by id desc limit ? offset ?",
            args + [size, (page - 1) * size]
        ).fetchall()
        for r in rows:
            out["items"].append({
                "id": r["id"],
                "device_uuid": r["device_uuid"],
                "timestamp": r["timestamp"],
                "level": (r["level"] or "log").lower(),
                "phase": (r["phase"] or "").upper() or "—",
                "message": r["message"] or "",
                "tags": _json_safe(r["tags_json"]),
                "extra": _json_safe(r["extra_json"]),
                "source_ip": r["source_ip"],
            })

        # 漏斗统计（不受分页影响，受筛选影响）
        for r in con.execute(
            "select coalesce(phase,'—') p, count(*) c from device_exploit_logs" + wsql + " group by 1 order by c desc",
            args
        ):
            out["phases"].append({"phase": (r["p"] or "—").upper(), "count": r["c"]})

        lv = {}
        for r in con.execute(
            "select lower(coalesce(level,'log')) l, count(*) c from device_exploit_logs group by 1"
        ):
            lv[r["l"]] = r["c"]
        out["stats"]["levels"] = lv
        out["stats"]["all"] = con.execute("select count(*) from device_exploit_logs").fetchone()[0]
        out["stats"]["devices"] = con.execute(
            "select count(distinct device_uuid) from device_exploit_logs").fetchone()[0]
        last = con.execute("select max(timestamp) from device_exploit_logs").fetchone()[0]
        out["stats"]["last_at"] = last or ""

        # 设备下拉（带版本信息）
        devmap = {}
        try:
            for r in con.execute(
                "select d.device_uuid u, d.os_version v, d.device_model m, d.compatible_level l, "
                "d.exploit_status s, d.last_seen ls from devices d"
            ):
                devmap[r["u"]] = {"os_version": r["v"], "model": r["m"], "level": r["l"],
                                  "status": r["s"], "last_seen": r["ls"]}
        except Exception:
            pass
        for r in con.execute(
            "select device_uuid u, count(*) c, max(timestamp) t from device_exploit_logs group by 1 order by t desc"
        ):
            meta = devmap.get(r["u"], {})
            out["devices"].append({
                "device_uuid": r["u"], "count": r["c"], "last_at": r["t"],
                "os_version": meta.get("os_version"),
                "model": meta.get("model"),
                "compatible_level": meta.get("level"),
                "exploit_status": meta.get("status"),
            })

        # 最近请求级日志（同设备/无筛选时给最近 30 条）
        http_where, http_args = [], []
        if dev:
            http_where.append("(device_uuid = ? or 1=0)")
            http_args.append(dev)
        hsql = (" where " + " and ".join(http_where)) if http_where else ""
        for r in con.execute(
            "select id, timestamp, ip, method, path, status_code, user_agent, log_type, device_uuid, channel_id, template_id "
            "from logs" + hsql + " order by id desc limit 30", http_args
        ):
            out["http"].append({
                "id": r["id"], "timestamp": r["timestamp"], "ip": r["ip"],
                "method": r["method"], "path": r["path"],
                "status_code": r["status_code"], "log_type": r["log_type"],
                "device_uuid": r["device_uuid"],
                "channel_id": r["channel_id"], "template_id": r["template_id"],
                "user_agent": (r["user_agent"] or "")[:160],
            })
    except Exception as e:
        return {"ok": False, "error": "日志查询失败: %s" % e}
    finally:
        con.close()

    # 合并三个来源成一条时间流：阶段遥测(DB) + 请求日志(DB) + 设备原始日志文件
    stream = []
    for it in out["items"]:
        stream.append({"ts": str(it["timestamp"] or ""), "source": "telemetry", "device_uuid": it["device_uuid"],
                       "phase": it["phase"], "level": it["level"], "text": it["message"],
                       "ip": it["source_ip"], "status": None})
    for it in out["http"]:
        if dev and it.get("device_uuid") != dev:
            continue
        if q and q.lower() not in ("%s %s" % (it.get("method"), it.get("path"))).lower():
            continue
        if phase and phase not in ("HTTP",):
            continue
        if level and level != "http":
            continue
        _sc = it.get("status_code")
        _probe_404 = (_sc == 404 and it.get("path") in PROBE_404_PATHS)
        stream.append({"ts": str(it["timestamp"] or ""), "source": "request", "device_uuid": it.get("device_uuid"),
                       "phase": "HTTP", "level": "error" if (_sc or 0) >= 400 and not _probe_404 else "http",
                       "text": "%s %s → %s" % (it.get("method"), it.get("path"),
                                               _sc if _sc is not None else "—"),
                       "ip": it.get("ip"), "status": _sc})
    for ev in _device_file_events(only_uuid=dev or None):
        if phase and ev.get("phase") != phase:
            continue
        if level and ev.get("level") != level:
            continue
        if q and q.lower() not in (ev.get("text") or "").lower():
            continue
        stream.append({"ts": ev["ts"], "source": "file", "device_uuid": ev["device_uuid"],
                       "phase": ev["phase"], "level": ev["level"], "text": ev["text"],
                       "ip": ev.get("ip"), "status": ev.get("status")})
    stream.sort(key=lambda x: x["ts"], reverse=True)
    stream = _dedup_events(stream)
    out["stream"] = stream[:600]
    out["stream_total"] = len(stream)
    return out


def _dedup_events(events):
    """同一秒、同一句话的事件只留一条（DB 遥测与设备文本日志会重复记录同一条）。"""
    seen, out = set(), []
    for e in events:
        key = (str(e.get("ts") or "")[:19], re.sub(r"\s+", " ", str(e.get("text") or ""))[:140])
        if key in seen:
            continue
        seen.add(key)
        out.append(e)
    return out


FILE_LINE_RE = re.compile(r"^\[(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2})\]\s*(.*)$")
IOS_LOG_RE = re.compile(r"^\[IOS-LOG\]\[([A-Za-z0-9_]+)\]\s*(.*)$")
REQ_RE = re.compile(r'^\[REQUEST\]\s*"([A-Z]+) (\S+) HTTP/[\d.]+"\s*(\d{3})?')
PROBE_404_PATHS = {"/mcp", "/mcp/", "/api/mcp", "/sse"}
EXPLOG_RE = re.compile(r"^\[EXPLOIT-LOGS\]\s*(.*)$")


def _parse_log_line(dt, body, uuid):
    """把投递服务写进 logs/devices/*.log 的一行，解析成结构化事件。"""
    ev = {"ts": dt, "device_uuid": uuid, "source": "file", "kind": "raw",
          "phase": "RAW", "level": "log", "text": body, "ip": None, "status": None}
    m = IOS_LOG_RE.match(body)
    if m:
        ev["kind"] = "stage"
        ev["phase"] = (m.group(1) or "").upper()
        ev["text"] = m.group(2)
        low = ev["text"].lower()
        if "fail" in low or "error" in low:
            ev["level"] = "error"
        elif "warn" in low:
            ev["level"] = "warn"
        return ev
    m = REQ_RE.match(body)
    if m:
        ev["kind"] = "http"
        ev["phase"] = "HTTP"
        ev["level"] = "http"
        ev["method"] = m.group(1)
        ev["path"] = m.group(2)
        try:
            ev["status"] = int(m.group(3)) if m.group(3) else None
        except ValueError:
            ev["status"] = None
        ev["text"] = "%s %s → %s" % (m.group(1), m.group(2), m.group(3) or "—")
        if ev["status"] and ev["status"] >= 400:
            ev["level"] = "error"
        # Known public scanner probes (MCP/SSE) are not delivery-chain failures.
        if ev["status"] == 404 and ev.get("path") in PROBE_404_PATHS:
            ev["level"] = "http"
        return ev
    m = EXPLOG_RE.match(body)
    if m:
        ev["kind"] = "stage"
        ev["phase"] = "REPORT"
        ev["text"] = m.group(1)
        return ev
    # GET /path from ip (device: xxx) 这类访问行
    m = re.match(r"^(POST|GET|PUT|DELETE)\s+(\S+)\s+from\s+(\S+)", body)
    if m:
        ev["kind"] = "http"
        ev["phase"] = "HTTP"
        ev["level"] = "http"
        ev["method"] = m.group(1)
        ev["path"] = m.group(2)
        ev["ip"] = m.group(3)
        ev["text"] = "%s %s ← %s" % (m.group(1), m.group(2), m.group(3))
    return ev


def _device_file_events(only_uuid=None, per_file=300, max_files=80):
    """读 logs/devices/<日期>/<uuid>.log，投递服务写的原始逐行日志。"""
    out = []
    if not DEVICE_LOG_DIR.exists():
        return out
    try:
        files = [p for p in DEVICE_LOG_DIR.glob("*/*.log") if p.is_file()]
    except OSError:
        return out
    if only_uuid:
        files = [p for p in files if p.stem == only_uuid]
    files.sort(key=lambda p: p.stat().st_mtime if p.exists() else 0, reverse=True)
    for p in files[:max_files]:
        uuid = p.stem
        try:
            lines = p.read_text(encoding="utf-8", errors="ignore").splitlines()[-per_file:]
        except OSError:
            continue
        for ln in lines:
            m = FILE_LINE_RE.match(ln.strip())
            if not m:
                continue
            out.append(_parse_log_line(m.group(1), m.group(2), uuid))
    return out


def chain_timeline(params):
    """单台设备的完整时间线：阶段遥测 + 请求级日志 + 设备档案，按时间正序。"""
    uuid = (params or {}).get("device_uuid") or ""
    if not uuid:
        return {"ok": False, "error": "缺少设备标识"}
    out = {"ok": True, "device_uuid": uuid, "device": None, "events": [], "stage_file": None}
    try:
        con = _db()
    except Exception as e:
        return {"ok": False, "error": "日志库读取失败: %s" % e}
    try:
        r = con.execute(
            "select device_uuid, os_version, device_model, compatible_level, exploit_status, status, "
            "first_seen, last_seen, ip, channel_id, template_id, hw_model, browser_name, safari_version, "
            "webkit_version, os_type, user_agent, access_path, note "
            "from devices where device_uuid = ?", (uuid,)
        ).fetchone()
        if r:
            out["device"] = {k: r[k] for k in r.keys()}
            out["device"]["user_agent"] = (r["user_agent"] or "")[:220]
            vk = _vkey(r["os_version"])
            if vk:
                flag, stage2 = _route_for(vk[0])
                out["stage_file"] = {"flag": flag, "stage2": stage2, "os_version": r["os_version"]}

        events = []
        for x in con.execute(
            "select timestamp, level, phase, message, source_ip from device_exploit_logs "
            "where device_uuid = ? order by id asc limit 800", (uuid,)
        ):
            events.append({
                "ts": str(x["timestamp"] or ""), "kind": "stage",
                "level": (x["level"] or "log").lower(),
                "phase": (x["phase"] or "").upper() or "—",
                "text": x["message"] or "", "ip": x["source_ip"],
            })
        for x in con.execute(
            "select timestamp, ip, method, path, status_code, log_type from logs "
            "where device_uuid = ? order by id asc limit 400", (uuid,)
        ):
            events.append({
                "ts": str(x["timestamp"] or ""), "kind": "http",
                "level": "http",
                "phase": "HTTP",
                "text": "%s %s → %s" % (x["method"], x["path"], x["status_code"] if x["status_code"] is not None else "—"),
                "ip": x["ip"],
            })
        for ev in _device_file_events(only_uuid=uuid):
            events.append({"ts": ev["ts"], "kind": ev["kind"], "level": ev["level"],
                           "phase": ev["phase"], "text": ev["text"], "ip": ev.get("ip")})
        events.sort(key=lambda e: e["ts"])
        out["events"] = _dedup_events(events)
    except Exception as e:
        return {"ok": False, "error": "时间线读取失败: %s" % e}
    finally:
        con.close()
    return out


def _json_safe(raw):
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return raw


def _int(v, d):
    try:
        return int(v)
    except (TypeError, ValueError):
        return d
