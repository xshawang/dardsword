"""解析 backend/logs/chain_access.log（B9/C10 链访问）。"""
import os
import re
from datetime import datetime, date
from typing import List, Optional, Tuple

_LOG_NAME = "chain_access.log"

_STAGE_MAP = (
    (re.compile(r"b\.html|boot", re.I), "加载"),
    (re.compile(r"f\.html|root\.js", re.I), "初始化"),
    (re.compile(r"r\.js|m\.js|m6|w4|w6|payload", re.I), "执行"),
    (re.compile(r"\.js$", re.I), "资源"),
)


def _log_path() -> str:
    base = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.join(base, "logs", _LOG_NAME)


def _infer_stage(path: str) -> str:
    for pat, label in _STAGE_MAP:
        if pat.search(path or ""):
            return label
    return "访问"


def _parse_line(line: str) -> Optional[dict]:
    line = line.strip()
    if not line:
        return None
    m = re.match(
        r"^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \| (\d+|BLOCK|404) \| (\w+) \| ([^|]+) \| ([^|]+?)(?:\s\|.*)?$",
        line,
    )
    if m:
        ts, status, chain, path, ip = m.group(1), m.group(2), m.group(3), m.group(4).strip(), m.group(5).strip()
    else:
        m2 = re.match(r"^(\d+|BLOCK|404) \| (\w+) \| ([^|]+) \| ([^|]+?)(?:\s\|.*)?$", line)
        if not m2:
            return None
        ts = ""
        status, chain, path, ip = m2.group(1), m2.group(2), m2.group(3).strip(), m2.group(4).strip()

    chain_u = chain.upper()
    if chain_u not in ("B9", "C10"):
        return None

    ios_version = "18.0" if chain_u == "B9" else "19.0"
    stage = _infer_stage(path)
    if status in ("BLOCK", "404"):
        stage = "失败"

    created_at = ts
    if ts:
        try:
            created_at = datetime.strptime(ts, "%Y-%m-%d %H:%M:%S").isoformat()
        except Exception:
            pass

    return {
        "chain": chain_u,
        "status_code": status,
        "path": path,
        "source_ip": ip if ip and ip != "-" else "",
        "stage": stage,
        "ios_version": ios_version,
        "device_udid": "-",
        "user_agent": "-",
        "created_at": created_at or "",
    }


def read_chain_access_logs(
    chain: Optional[str] = None,
    page: int = 1,
    page_size: int = 20,
    keyword: Optional[str] = None,
    stage: Optional[str] = None,
    max_tail_lines: int = 50000,
) -> Tuple[int, List[dict]]:
    path = _log_path()
    if not os.path.isfile(path):
        return 0, []

    chain_f = chain.upper() if chain else None
    rows: List[dict] = []
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            lines = f.readlines()
        if len(lines) > max_tail_lines:
            lines = lines[-max_tail_lines:]
        for i, line in enumerate(lines):
            row = _parse_line(line)
            if not row:
                continue
            if chain_f and row["chain"] != chain_f:
                continue
            if keyword and keyword not in row.get("path", "") and keyword not in row.get("source_ip", ""):
                continue
            if stage and row.get("stage") != stage:
                continue
            row["id"] = i + 1
            rows.append(row)
    except Exception:
        return 0, []

    rows.reverse()
    total = len(rows)
    start = (page - 1) * page_size
    return total, rows[start : start + page_size]


def count_today_chain_hits(chain: str) -> int:
    path = _log_path()
    if not os.path.isfile(path):
        return 0
    today_s = date.today().isoformat()
    chain_u = chain.upper()
    n = 0
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if today_s not in line[:10]:
                    continue
                if f"| {chain_u} |" not in line:
                    continue
                if "| 200 |" in line:
                    n += 1
    except Exception:
        pass
    return n
