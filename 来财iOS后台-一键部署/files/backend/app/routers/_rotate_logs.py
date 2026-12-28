"""数据保留 / 日志轮转（上游快照缺 `routers/_rotate_logs.py`，本包补齐）。

调用点（app/main.py:205）：
    await run_daily_if_needed(force=force)

每个 tick 调一次；内部用 `data/.last_rotate` 做「一天只能跑一次」的闸。
force=True 时（落在配置的轮转时间窗内）无脑执行。

做的事（顺序固定）：
  1. logs 表：超过 retention.log_days 的行 → 先 gz 归档到 logs_archive/，再分批删
  2. audit_logs：超过 retention.audit_days → 直接分批删
  3. exfil_data：超过 retention.exfil_days → 直接分批删
  4. 文件日志：backend/logs/*.log 超过 retention.fs_log_days → 删除

所有阈值读 settings（DB > .env > 默认），0 表示永久保留、跳过该步。
"""
from __future__ import annotations

import gzip
import json
import logging
import os
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import bindparam, text

from ..database import SessionLocal
from ..config_constants import cfg_int

logger = logging.getLogger("rotate")
BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent
STATE_FILE = BACKEND_ROOT / "data" / ".last_rotate"
ARCHIVE_DIR = BACKEND_ROOT / "logs_archive"
FS_LOG_DIR = BACKEND_ROOT / "logs"


def _already_ran_today() -> bool:
    try:
        return STATE_FILE.read_text().strip() == datetime.now().strftime("%Y-%m-%d")
    except OSError:
        return False


def _mark_ran() -> None:
    try:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        STATE_FILE.write_text(datetime.now().strftime("%Y-%m-%d"))
    except OSError:
        logger.warning("rotate: 状态文件写入失败，下次 tick 可能重复执行")


def _archive_and_delete(db, table: str, ts_col: str, days: int, batch: int) -> int:
    """先 gz 归档再分批删，返回删除行数。"""
    if days <= 0:
        return 0
    cutoff = datetime.now() - timedelta(days=days)
    total = 0
    while True:
        rows = db.execute(
            text(f"SELECT * FROM {table} WHERE {ts_col} < :c LIMIT :b"),
            {"c": cutoff, "b": batch},
        ).mappings().all()
        if not rows:
            break
        ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        out = ARCHIVE_DIR / f"{table}_{stamp}_{total}.jsonl.gz"
        with gzip.open(out, "wt", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps({k: str(v) for k, v in r.items()}, ensure_ascii=False) + "\n")
        ids = [r["id"] for r in rows]
        db.execute(text(f"DELETE FROM {table} WHERE id IN :ids")
                   .bindparams(bindparam("ids", expanding=True)), {"ids": ids})
        db.commit()
        total += len(rows)
        if len(rows) < batch:
            break
    return total


def _delete_plain(db, table: str, ts_col: str, days: int, chunk: int) -> int:
    if days <= 0:
        return 0
    cutoff = datetime.now() - timedelta(days=days)
    total = 0
    while True:
        res = db.execute(
            text(f"DELETE FROM {table} WHERE id IN "
                 f"(SELECT id FROM {table} WHERE {ts_col} < :c LIMIT :b)"),
            {"c": cutoff, "b": chunk},
        )
        db.commit()
        n = res.rowcount or 0
        total += n
        if n < chunk:
            break
    return total


def _trim_fs_logs(days: int) -> int:
    if days <= 0 or not FS_LOG_DIR.is_dir():
        return 0
    cutoff = (datetime.now() - timedelta(days=days)).timestamp()
    n = 0
    for p in FS_LOG_DIR.glob("*.log*"):
        try:
            if p.stat().st_mtime < cutoff:
                p.unlink()
                n += 1
        except OSError:
            continue
    return n


async def run_daily_if_needed(force: bool = False) -> dict:
    """一天一次；force=True 时立即执行。返回统计字典（也写日志）。"""
    if not force and _already_ran_today():
        return {"skipped": "already_ran_today"}

    db = SessionLocal()
    stats: dict = {}
    try:
        log_days = cfg_int(db, "retention.log_days")
        audit_days = cfg_int(db, "retention.audit_days")
        exfil_days = cfg_int(db, "retention.exfil_days")
        fs_days = cfg_int(db, "retention.fs_log_days")
        batch = max(1, cfg_int(db, "retention.archive_batch_rows"))
        chunk = max(1, cfg_int(db, "retention.delete_chunk_rows"))
        exfil_chunk = max(1, cfg_int(db, "retention.exfil_delete_chunk_rows"))

        stats["logs_archived"] = _archive_and_delete(db, "logs", "timestamp", log_days, batch)
        stats["audit_deleted"] = _delete_plain(db, "audit_logs", "timestamp", audit_days, chunk)
        stats["exfil_deleted"] = _delete_plain(db, "exfil_data", "uploaded_at", exfil_days, exfil_chunk)
        stats["fs_logs_deleted"] = _trim_fs_logs(fs_days)
        _mark_ran()
        logger.info("rotate 完成 %s", stats)
    except Exception:
        db.rollback()
        logger.exception("rotate 失败")
        stats["error"] = True
    finally:
        db.close()
    return stats
