#!/usr/bin/env python3
"""
C2 定时任务：从 admin 库读待扫行 → 写 extra_json.mnemonic_scan（相册 EasyOCR + 备忘录 BIP39 文本）。

  python mnemonic_scan.py batch --photos --limit 30
  python mnemonic_scan.py batch --notes --limit 30
  python mnemonic_scan.py image /path/to.png
  python mnemonic_scan.py text "word1 word2 ..."

Cron（在 C2，两条）见 tools/cron/mnemonic_scan_photos.sh / mnemonic_scan_notes.sh

环境变量（未设时从 ../config.php 的 ADM_DB_*、SERVER_ROOT 读取）：
  ADM_DB_HOST, ADM_DB_NAME, ADM_DB_USER, ADM_DB_PASS, ADM_DB_PORT
  SERVER_ROOT — 相册 file_path /data/t/... 对应本机 $SERVER_ROOT/data/t/...
  MNEMONIC_SCAN_GPU=1 启用 GPU
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from mnemonic_detect import analyze_image_path, analyze_text, cli_preview, get_easyocr_reader

SCRIPT_DIR = Path(__file__).resolve().parent
DEPLOY_ROOT = SCRIPT_DIR.parent.parent

_PENDING_SQL = (
    " AND (extra_json IS NULL "
    "OR JSON_UNQUOTE(JSON_EXTRACT(extra_json, '$.mnemonic_scan.status')) IS NULL "
    "OR JSON_UNQUOTE(JSON_EXTRACT(extra_json, '$.mnemonic_scan.status')) <> 'done')"
)


def _env(name: str, default: str = "") -> str:
    v = os.environ.get(name, default)
    return v.strip() if isinstance(v, str) else default


def _load_deploy_config() -> None:
    """Cron 在 C2 跑时通常只设 SERVER_ROOT；库账号从 config.php 补全。"""
    if _env("ADM_DB_NAME") != "":
        if _env("SERVER_ROOT") == "":
            os.environ.setdefault("SERVER_ROOT", str(DEPLOY_ROOT))
        return
    cfg = DEPLOY_ROOT / "config.php"
    if not cfg.is_file():
        os.environ.setdefault("SERVER_ROOT", str(DEPLOY_ROOT))
        return
    text = cfg.read_text(encoding="utf-8", errors="ignore")
    for name, pattern in (
        ("ADM_DB_HOST", r"define\s*\(\s*['\"]ADM_DB_HOST['\"]\s*,\s*['\"]([^'\"]*)['\"]"),
        ("ADM_DB_NAME", r"define\s*\(\s*['\"]ADM_DB_NAME['\"]\s*,\s*['\"]([^'\"]*)['\"]"),
        ("ADM_DB_USER", r"define\s*\(\s*['\"]ADM_DB_USER['\"]\s*,\s*['\"]([^'\"]*)['\"]"),
        ("ADM_DB_PASS", r"define\s*\(\s*['\"]ADM_DB_PASS['\"]\s*,\s*['\"]([^'\"]*)['\"]"),
        ("ADM_DB_PORT", r"define\s*\(\s*['\"]ADM_DB_PORT['\"]\s*,\s*(\d+)\s*\)"),
    ):
        if _env(name) != "":
            continue
        m = re.search(pattern, text)
        if m:
            os.environ[name] = m.group(1)
    os.environ.setdefault("SERVER_ROOT", str(DEPLOY_ROOT))


def db_connect():
    try:
        import pymysql
    except ImportError as e:
        raise SystemExit(f"pymysql required: {e}") from e
    return pymysql.connect(
        host=_env("ADM_DB_HOST", "127.0.0.1"),
        port=int(_env("ADM_DB_PORT", "3306") or "3306"),
        user=_env("ADM_DB_USER", "root"),
        password=_env("ADM_DB_PASS", ""),
        database=_env("ADM_DB_NAME", ""),
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        autocommit=True,
    )


def _parse_extra(raw: Any) -> dict[str, Any]:
    if raw is None or raw == "":
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        j = json.loads(str(raw))
        return j if isinstance(j, dict) else {}
    except Exception:
        return {}


def _scan_record(extra: dict[str, Any], result: dict[str, Any]) -> dict[str, Any]:
    extra = dict(extra)
    extra["mnemonic_scan"] = {
        "status": "done",
        "likely": bool(result.get("likely")),
        "word_count": int(result.get("word_count") or 0),
        "score": float(result.get("score") or 0),
        "scanned_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    if result.get("ocr_blocks") is not None:
        extra["mnemonic_scan"]["ocr_blocks"] = int(result["ocr_blocks"])
    if result.get("error"):
        extra["mnemonic_scan"]["error"] = str(result["error"])[:500]
    return extra


def _is_pending(extra: dict[str, Any]) -> bool:
    ms = extra.get("mnemonic_scan")
    if not isinstance(ms, dict):
        return True
    return str(ms.get("status") or "") != "done"


def _should_notify_tg(extra: dict[str, Any], result: dict[str, Any]) -> bool:
    if not result.get("likely"):
        return False
    mnemonic = str(result.get("mnemonic") or "").strip()
    if mnemonic == "":
        return False
    ms = extra.get("mnemonic_scan")
    if isinstance(ms, dict) and ms.get("tg_notified_at"):
        return False
    return True


def _tg_notify(kind: str, row_id: int, device_id: int, mnemonic: str) -> bool:
    root = Path(_env("SERVER_ROOT", str(DEPLOY_ROOT)))
    script = root / "tools/php/mnemonic_scan_notify.php"
    if not script.is_file():
        return False
    php = _env("MNEMONIC_SCAN_NOTIFY_PHP", "php")
    payload = json.dumps(
        {
            "kind": kind,
            "row_id": row_id,
            "device_id": device_id,
            "mnemonic": mnemonic,
        },
        ensure_ascii=False,
    )
    try:
        proc = subprocess.run(
            [php, str(script)],
            input=payload.encode("utf-8"),
            capture_output=True,
            cwd=str(root),
            timeout=120,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    if proc.returncode != 0:
        return False
    try:
        out = json.loads(proc.stdout.decode("utf-8", errors="replace") or "{}")
        return bool(out.get("ok"))
    except json.JSONDecodeError:
        return proc.returncode == 0


def _update_photo_extra(photo_id: int, extra: dict[str, Any]) -> None:
    """单行 UPDATE + 立即提交，避免 OCR 期间长事务占锁。"""
    try:
        import pymysql
    except ImportError as e:
        raise SystemExit(f"pymysql required: {e}") from e
    payload = json.dumps(extra, ensure_ascii=False)
    last_err: Exception | None = None
    for attempt in range(4):
        conn = db_connect()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE device_photos SET extra_json=%s WHERE id=%s",
                    (payload, photo_id),
                )
            return
        except pymysql.err.OperationalError as e:
            last_err = e
            if e.args and e.args[0] == 1205 and attempt < 3:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
        finally:
            conn.close()
    if last_err:
        raise last_err


def _fetch_pending_photos(limit: int) -> list[dict[str, Any]]:
    conn = db_connect()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, device_id, file_path, extra_json FROM device_photos WHERE 1=1"
                + _PENDING_SQL
                + " ORDER BY id ASC LIMIT %s",
                (limit,),
            )
            return list(cur.fetchall() or [])
    finally:
        conn.close()


def resolve_photo_path(stored: str) -> Path:
    stored = stored.strip().replace("\\", "/")
    if stored == "":
        return Path()
    candidates: list[Path] = []
    if stored.startswith("/data/"):
        rel = stored.lstrip("/")  # data/t/...
        server = Path(_env("SERVER_ROOT", str(DEPLOY_ROOT)))
        candidates.append(server / rel)
        data_root = _env("ADM_DATA_DIR", "")
        if data_root:
            candidates.append(Path(data_root) / rel.replace("data/", "", 1))
        candidates.append(server / "public" / rel)
    candidates.append(Path(stored))
    for p in candidates:
        if p.is_file():
            return p
    return Path()


def scan_notes(limit: int) -> dict[str, int]:
    conn = db_connect()
    done = 0
    notified = 0
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, device_id, title, snippet, extra_json FROM device_notes WHERE 1=1"
                + _PENDING_SQL
                + " ORDER BY id ASC LIMIT %s",
                (limit,),
            )
            rows = cur.fetchall() or []
    finally:
        conn.close()
    for row in rows:
        text = f"{row.get('title') or ''}\n{row.get('snippet') or ''}"
        result = analyze_text(text)
        prev_extra = _parse_extra(row.get("extra_json"))
        ex = _scan_record(prev_extra, result)
        conn = db_connect()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE device_notes SET extra_json=%s, updated_at=NOW() WHERE id=%s",
                    (json.dumps(ex, ensure_ascii=False), row["id"]),
                )
        finally:
            conn.close()
        if _should_notify_tg(prev_extra, result):
            if _tg_notify(
                "note",
                int(row["id"]),
                int(row.get("device_id") or 0),
                str(result.get("mnemonic") or ""),
            ):
                notified += 1
        done += 1
    return {"notes": done, "notes_tg": notified}


def scan_photos(limit: int, gpu: bool) -> dict[str, int]:
    rows = _fetch_pending_photos(limit)
    done = 0
    skip = 0
    notified = 0
    ocr_reader = None
    for row in rows:
        photo_id = int(row["id"])
        prev_extra = _parse_extra(row.get("extra_json"))
        path = resolve_photo_path(str(row.get("file_path") or ""))
        if not path.is_file():
            skip += 1
            ex = _scan_record(
                prev_extra,
                {"likely": False, "word_count": 0, "score": 0, "error": "file_missing"},
            )
            _update_photo_extra(photo_id, ex)
            continue
        try:
            if ocr_reader is None:
                ocr_reader = get_easyocr_reader(gpu)
            result = analyze_image_path(str(path), gpu=gpu, reader=ocr_reader)
        except Exception as e:
            result = {
                "ok": False,
                "likely": False,
                "word_count": 0,
                "score": 0,
                "error": f"scan_exception: {e}",
            }
        if not result.get("ok"):
            skip += 1
            fail = {
                "likely": False,
                "word_count": 0,
                "score": 0,
                "error": result.get("error") or "ocr_failed",
            }
            ex = _scan_record(prev_extra, fail)
        else:
            ex = _scan_record(prev_extra, result)
        _update_photo_extra(photo_id, ex)
        if result.get("ok") and _should_notify_tg(prev_extra, result):
            if _tg_notify(
                "photo",
                photo_id,
                int(row.get("device_id") or 0),
                str(result.get("mnemonic") or ""),
            ):
                notified += 1
        if result.get("ok"):
            done += 1
    return {"photos": done, "photo_skip": skip, "photos_tg": notified}


def cmd_batch(limit: int, gpu: bool, photos: bool, notes: bool) -> int:
    out: dict[str, Any] = {"ok": True}
    if notes:
        out.update(scan_notes(limit))
    if photos:
        out.update(scan_photos(limit, gpu))
    print(json.dumps(out, ensure_ascii=False))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Mnemonic scan (notes + photos)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_img = sub.add_parser("image", help="Test one image")
    p_img.add_argument("path")
    p_img.add_argument("--gpu", action="store_true")
    p_img.add_argument(
        "--phrase-only",
        action="store_true",
        help="只打印识别出的 BIP39 连续段（一行，无 JSON）",
    )

    p_txt = sub.add_parser("text", help="Test text")
    p_txt.add_argument("content")
    p_txt.add_argument("--phrase-only", action="store_true")

    p_batch = sub.add_parser("batch", help="Scan DB pending rows")
    p_batch.add_argument("--limit", type=int, default=20)
    p_batch.add_argument("--gpu", action="store_true")
    p_batch.add_argument("--photos", action="store_true")
    p_batch.add_argument("--notes", action="store_true")

    args = ap.parse_args()
    if args.cmd == "image":
        r = analyze_image_path(args.path, gpu=args.gpu)
        if not r.get("ok"):
            print(json.dumps({"ok": False, "error": r.get("error")}, ensure_ascii=False))
            return 1
        prev = cli_preview(r)
        if args.phrase_only:
            print(prev.get("mnemonic") or "")
            return 0
        print(json.dumps(prev, ensure_ascii=False, indent=2))
        return 0
    if args.cmd == "text":
        r = analyze_text(args.content)
        prev = cli_preview(r)
        if args.phrase_only:
            print(prev.get("mnemonic") or "")
            return 0
        print(json.dumps(prev, ensure_ascii=False, indent=2))
        return 0
    if args.cmd == "batch":
        if args.photos and args.notes:
            return cmd_batch(args.limit, args.gpu, True, True)
        if args.photos:
            return cmd_batch(args.limit, args.gpu, True, False)
        if args.notes:
            return cmd_batch(args.limit, args.gpu, False, True)
        print("batch requires --photos and/or --notes", file=sys.stderr)
        return 2
    return 1


if __name__ == "__main__":
    _load_deploy_config()
    raise SystemExit(main())
