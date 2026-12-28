"""
通用 SQLite 解析工具
从 DarkSword 采集的 iOS SQLite 数据库文件中提取结构化数据
支持: sms.db / NoteStore.sqlite / AddressBook.sqlitedb / History.db
      ChatStorage.sqlite (WhatsApp) / postbox_db (Telegram)
"""

import os
import sqlite3
import json
import plistlib
import datetime
from typing import List, Dict, Any, Optional

def _safe_ts(val) -> str:
    """Apple Core Data 时间戳 (978307200 偏移) 或 Unix 时间戳 -> ISO 字符串"""
    if val is None:
        return ""
    try:
        ts = float(val)
        if ts > 1e18:
            ts = ts / 1e9
        if ts < 1e9:  # Core Data epoch
            ts += 978307200
        return datetime.datetime.fromtimestamp(ts).isoformat()
    except Exception:
        return str(val)


def _open_db(path: str) -> Optional[sqlite3.Connection]:
    """安全打开 SQLite 数据库（只读）"""
    if not os.path.isfile(path):
        return None
    try:
        conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        return conn
    except Exception:
        return None


# ── 短信 sms.db ──────────────────────────────────────────────
def parse_sms(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        cur = conn.execute("""
            SELECT m.ROWID, m.text, m.date, m.is_from_me,
                   m.date_read, m.date_delivered,
                   h.id AS address
            FROM message m
            LEFT JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
            LEFT JOIN chat_handle_join chj ON chj.chat_id = cmj.chat_id
            LEFT JOIN handle h ON h.ROWID = chj.handle_id
            ORDER BY m.date DESC LIMIT 500
        """)
        rows = cur.fetchall()
        return [
            {
                "id": r["ROWID"],
                "text": r["text"] or "",
                "date": _safe_ts(r["date"]),
                "is_from_me": bool(r["is_from_me"]),
                "address": r["address"] or "",
            }
            for r in rows
        ]
    except Exception:
        return []
    finally:
        conn.close()


# ── 备忘录 NoteStore.sqlite / notes.sqlite ────────────────────

def _extract_note_text(data: bytes) -> str:
    """从 Apple Notes protobuf 数据中提取纯文本。
    Apple Notes 的 .proto 结构大致:
      message NoteStoreProto { bytes ... = 2; }
    文本内容以 UTF-8 编码嵌入在 length-delimited 字段中。
    简单方法：提取所有连续的 UTF-8 可读文本段。"""
    segments = []
    i = 0
    while i < len(data):
        # 找连续的 UTF-8 可读段
        start = i
        chars = []
        while i < len(data):
            b = data[i]
            if b == 0x0a:  # \n
                chars.append('\n')
                i += 1
            elif 32 <= b < 127:  # ASCII printable
                chars.append(chr(b))
                i += 1
            elif b >= 0xc0:  # UTF-8 multi-byte start
                seq_len = 2 if b < 0xe0 else (3 if b < 0xf0 else 4)
                if i + seq_len <= len(data):
                    try:
                        ch = data[i:i+seq_len].decode("utf-8")
                        chars.append(ch)
                        i += seq_len
                        continue
                    except UnicodeDecodeError:
                        break
                else:
                    break
            else:
                break
        text = "".join(chars).strip()
        if len(text) > 2:
            segments.append(text)
        i = max(i + 1, start + 1)
    # 合并最长的连续文本段（通常第一个最长的就是正文）
    if not segments:
        return ""
    # 只保留有实际中文/英文内容的段（过滤掉 protobuf 残留的短乱码）
    import re as _re_seg
    meaningful = []
    for s in segments:
        # 至少包含一个中文字符或一个英文单词(3+字母)
        if _re_seg.search(r'[\u4e00-\u9fff]', s) or _re_seg.search(r'[a-zA-Z]{3,}', s) or _re_seg.search(r'\d{3,}', s):
            # 排除包含罕见 Unicode 的段（protobuf 残留伪装成可读段）
            total_ch = len(s)
            rare_count = len(_re_seg.findall(r'[\u0250-\u036f\ufb00-\ufdff\ufe00-\ufeff\u0100-\u024f]', s))
            if total_ch > 0 and rare_count / total_ch > 0.1:
                continue  # 罕见字符占比超过10%，跳过
            meaningful.append(s)
    return "\n".join(meaningful)


def parse_notes(upload_dir: str) -> List[Dict[str, Any]]:
    results = []
    for fname in os.listdir(upload_dir):
        fl = fname.lower()
        if "notestore" in fl and fl.endswith(".sqlite"):
            results.extend(_parse_notestore(os.path.join(upload_dir, fname)))
        elif fl == "notes.sqlite":
            results.extend(_parse_notes_legacy(os.path.join(upload_dir, fname)))
    return results


def _parse_notestore(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        # iOS NoteStore uses ZTITLE1 (not ZTITLE) and ZSNIPPET
        # Creation/modification dates may be in ZCREATIONDATE3/ZMODIFICATIONDATE1
        cur = conn.execute("""
            SELECT n.Z_PK,
                   COALESCE(n.ZTITLE, n.ZTITLE1) AS title,
                   n.ZSNIPPET,
                   COALESCE(n.ZCREATIONDATE, n.ZCREATIONDATE3) AS cdate,
                   COALESCE(n.ZMODIFICATIONDATE, n.ZMODIFICATIONDATE1) AS mdate,
                   nb.ZDATA
            FROM ZICCLOUDSYNCINGOBJECT n
            LEFT JOIN ZICNOTEDATA nb ON nb.ZNOTE = n.Z_PK
            WHERE n.ZTITLE IS NOT NULL
               OR n.ZTITLE1 IS NOT NULL
               OR n.ZSNIPPET IS NOT NULL
            ORDER BY COALESCE(n.ZMODIFICATIONDATE, n.ZMODIFICATIONDATE1) DESC
            LIMIT 200
        """)
        rows = cur.fetchall()
        results = []
        for r in rows:
            body = ""
            if r["ZDATA"]:
                try:
                    import gzip
                    raw = r["ZDATA"]
                    if isinstance(raw, bytes) and raw[:2] == b'\x1f\x8b':
                        raw = gzip.decompress(raw)
                    text = raw.decode("utf-8", errors="ignore") if isinstance(raw, bytes) else str(raw)
                    # Apple Notes protobuf 格式：提取纯文本内容
                    if isinstance(raw, bytes):
                        extracted = _extract_note_text(raw)
                        if extracted:
                            body = extracted.strip()[:2000]
                        else:
                            body = text.strip()[:2000]
                    else:
                        body = text.strip()[:2000]
                except Exception:
                    body = str(r["ZDATA"])[:200]
            results.append({
                "id": r["Z_PK"],
                "title": r["title"] or "",
                "snippet": r["ZSNIPPET"] or "",
                "body": body,
                "created": _safe_ts(r["cdate"]),
                "modified": _safe_ts(r["mdate"]),
            })
        return results
    except Exception:
        return []
    finally:
        conn.close()


def _parse_notes_legacy(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        # First try Core Data format (ZNOTE table)
        tables = [r[0] for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()]
        if "ZNOTE" in tables:
            return _parse_znote(conn)
        # Legacy format
        cur = conn.execute("""
            SELECT n.ROWID, n.title, n.summary,
                   n.creation_date, n.modification_date,
                   nb.data
            FROM note n
            LEFT JOIN note_bodies nb ON nb.note_id = n.ROWID
            ORDER BY n.modification_date DESC LIMIT 200
        """)
        rows = cur.fetchall()
        results = []
        for r in rows:
            body = ""
            if r["data"]:
                try:
                    body = r["data"].decode("utf-8", errors="ignore")[:2000]
                except Exception:
                    pass
            results.append({
                "id": r["ROWID"],
                "title": r["title"] or "",
                "snippet": r["summary"] or "",
                "body": body,
                "created": _safe_ts(r["creation_date"]),
                "modified": _safe_ts(r["modification_date"]),
            })
        return results
    except Exception:
        return []
    finally:
        conn.close()


def _parse_znote(conn) -> List[Dict[str, Any]]:
    """Parse Core Data format notes (ZNOTE table)."""
    try:
        cur = conn.execute("""
            SELECT n.Z_PK, n.ZTITLE, n.ZSUMMARY,
                   n.ZCREATIONDATE, n.ZMODIFICATIONDATE,
                   nb.ZCONTENT
            FROM ZNOTE n
            LEFT JOIN ZNOTEBODY nb ON nb.ZOWNER = n.Z_PK
            ORDER BY n.ZMODIFICATIONDATE DESC LIMIT 200
        """)
        rows = cur.fetchall()
        results = []
        for r in rows:
            body = ""
            content = r["ZCONTENT"]
            if content:
                if isinstance(content, bytes):
                    body = content.decode("utf-8", errors="ignore")[:2000]
                else:
                    body = str(content)[:2000]
            results.append({
                "id": r["Z_PK"],
                "title": r["ZTITLE"] or "",
                "snippet": r["ZSUMMARY"] or body[:200],
                "body": body,
                "created": _safe_ts(r["ZCREATIONDATE"]),
                "modified": _safe_ts(r["ZMODIFICATIONDATE"]),
            })
        return results
    except Exception:
        return []


# ── 联系人 AddressBook.sqlitedb ───────────────────────────────
def parse_contacts(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        cur = conn.execute("""
            SELECT p.ROWID, p.First, p.Last, p.Organization,
                   p.CreationDate, p.ModificationDate
            FROM ABPerson p
            ORDER BY p.ModificationDate DESC LIMIT 500
        """)
        persons = cur.fetchall()
        results = []
        for p in persons:
            pid = p["ROWID"]
            phones = []
            emails = []
            try:
                mv = conn.execute(
                    "SELECT property, label, value FROM ABMultiValue WHERE record_id=?",
                    (pid,),
                ).fetchall()
                for v in mv:
                    prop = v["property"]
                    val = v["value"] or ""
                    if prop == 3:
                        phones.append(val)
                    elif prop == 4:
                        emails.append(val)
            except Exception:
                pass
            name_parts = [p["First"] or "", p["Last"] or ""]
            name = " ".join(x for x in name_parts if x).strip()
            results.append({
                "id": pid,
                "name": name or p["Organization"] or "未知",
                "organization": p["Organization"] or "",
                "phones": phones,
                "emails": emails,
                "created": _safe_ts(p["CreationDate"]),
            })
        return results
    except Exception:
        return []
    finally:
        conn.close()


# ── 浏览器历史 History.db ─────────────────────────────────────
def parse_browser_history(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        # Safari History.db schema varies — try flexible query
        cur = conn.execute("""
            SELECT hi.id, hi.url, hi.visit_count,
                   hv.visit_time
            FROM history_items hi
            LEFT JOIN history_visits hv ON hv.history_item = hi.id
            ORDER BY hv.visit_time DESC LIMIT 500
        """)
        rows = cur.fetchall()
        if not rows:
            # Fallback: just items without visits
            cur = conn.execute(
                "SELECT id, url, visit_count FROM history_items LIMIT 500"
            )
            rows = cur.fetchall()
            return [
                {
                    "id": r["id"],
                    "url": r["url"] or "",
                    "title": "",
                    "visit_count": r["visit_count"] or 0,
                    "visit_time": "",
                }
                for r in rows
            ]
        return [
            {
                "id": r["id"],
                "url": r["url"] or "",
                "title": "",
                "visit_count": r["visit_count"] or 0,
                "visit_time": _safe_ts(r["visit_time"]),
            }
            for r in rows
        ]
    except Exception:
        return []
    finally:
        conn.close()


# ── WhatsApp ChatStorage.sqlite ───────────────────────────────
def parse_whatsapp(upload_dir: str) -> List[Dict[str, Any]]:
    results = []
    for fname in os.listdir(upload_dir):
        fl = fname.lower()
        if "chatstorage" in fl and (fl.endswith(".sqlite") or fl.endswith("_sqlite")):
            results.extend(_parse_wa_chats(os.path.join(upload_dir, fname)))
    # 按 JID 去重，保留消息数最多的
    dedup: dict = {}
    for r in results:
        jid = r.get("jid", "")
        if jid not in dedup or r.get("message_count", 0) > dedup[jid].get("message_count", 0):
            dedup[jid] = r
    return sorted(dedup.values(), key=lambda x: x.get("last_message", ""), reverse=True)


def _parse_wa_chats(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        cur = conn.execute("""
            SELECT cs.Z_PK, cs.ZCONTACTJID, cs.ZPARTNERNAME,
                   cs.ZMESSAGECOUNTER, cs.ZLASTMESSAGEDATE
            FROM ZWACHATSESSION cs
            WHERE cs.ZCONTACTJID IS NOT NULL
            ORDER BY cs.ZLASTMESSAGEDATE DESC LIMIT 200
        """)
        rows = cur.fetchall()
        chats = []
        for r in rows:
            chat_pk = r["Z_PK"]
            chat = {
                "id": chat_pk,
                "jid": r["ZCONTACTJID"] or "",
                "name": r["ZPARTNERNAME"] or "",
                "message_count": r["ZMESSAGECOUNTER"] or 0,
                "last_message": _safe_ts(r["ZLASTMESSAGEDATE"]),
                "messages": [],
            }
            # 获取最近的消息
            try:
                msg_cur = conn.execute("""
                    SELECT ZTEXT, ZMESSAGEDATE, ZISFROMME, ZMESSAGETYPE
                    FROM ZWAMESSAGE
                    WHERE ZCHATSESSION = ?
                    ORDER BY ZMESSAGEDATE DESC LIMIT 50
                """, (chat_pk,))
                for mr in msg_cur.fetchall():
                    text = mr["ZTEXT"] or ""
                    if not text:
                        mtype = mr["ZMESSAGETYPE"] or 0
                        text = {5: "[图片]", 1: "[视频]", 2: "[语音]", 8: "[文档]"}.get(mtype, "[媒体]")
                    chat["messages"].append({
                        "text": text,
                        "time": _safe_ts(mr["ZMESSAGEDATE"]),
                        "from_me": bool(mr["ZISFROMME"]),
                    })
            except Exception:
                pass
            chats.append(chat)
        return chats
    except Exception:
        return []
    finally:
        conn.close()


# ── Telegram postbox_db ───────────────────────────────────────
def parse_telegram(upload_dir: str) -> List[Dict[str, Any]]:
    for fname in os.listdir(upload_dir):
        fl = fname.lower()
        if (("postbox" in fl or "db_sqlite" in fl or fl.startswith("tgdata"))
                and (fl.endswith(("_sqlite", ".sqlite", ".db")) or "sqlite" in fl)):
            return _parse_tg_postbox(os.path.join(upload_dir, fname))
    return []


def _parse_tg_postbox(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        tables = [r[0] for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()]

        # 统计各表数据量
        table_stats = []
        total_records = 0
        for t in sorted(tables):
            try:
                cnt = conn.execute(f"SELECT COUNT(*) FROM \"{t}\"").fetchone()[0]
                if cnt > 0:
                    table_stats.append({"table": t, "count": cnt})
                    total_records += cnt
            except Exception:
                pass

        # 尝试从 t7 (消息表) 提取可读文本
        messages = []
        if "t7" in tables:
            try:
                cur = conn.execute("SELECT key, value FROM t7 LIMIT 200")
                for r in cur.fetchall():
                    val = r[1]
                    if not isinstance(val, bytes):
                        continue
                    texts = _extract_readable_text(val)
                    if texts:
                        messages.append({
                            "text": " ".join(texts[:3])[:200],
                            "size": len(val),
                        })
            except Exception:
                pass

        msg_count = 0
        for ts in table_stats:
            if ts["table"] == "t7":
                msg_count = ts["count"]

        return [{
            "type": "postbox_summary",
            "total_records": total_records,
            "message_count": msg_count,
            "tables": table_stats,
            "sample_messages": messages[:50],
        }]
    except Exception:
        return []
    finally:
        conn.close()


def _extract_readable_text(data: bytes) -> list:
    """从 protobuf 二进制数据中提取可读 UTF-8 文本段"""
    texts = []
    i = 0
    while i < len(data):
        start = i
        readable = []
        while i < len(data):
            b = data[i]
            if 32 <= b < 127:
                readable.append(chr(b))
                i += 1
            elif b >= 0xC0 and i + 1 < len(data):
                try:
                    seq_len = 2 if b < 0xE0 else (3 if b < 0xF0 else 4)
                    ch = data[i:i+seq_len].decode("utf-8", errors="strict")
                    readable.append(ch)
                    i += seq_len
                except Exception:
                    break
            else:
                break
        if len(readable) > 4:
            text = "".join(readable).strip()
            skip = {"entities", "replyMarkup", "image/webp", "image/jpeg",
                    "sticker.webp", "sticker.webm", "video/mp4"}
            if text and text not in skip:
                texts.append(text)
        i = max(i + 1, start + 1)
    return texts


# ── 应用列表 installed_apps.txt ───────────────────────────────
def parse_installed_apps(upload_dir: str) -> List[Dict[str, Any]]:
    apps_file = os.path.join(upload_dir, "installed_apps.txt")
    if not os.path.isfile(apps_file):
        return []
    try:
        content = open(apps_file, "r", errors="ignore").read()
        apps = []
        # 结构化格式: [APP] / Bundle ID: / Type:
        if "[APP]" in content:
            current = {}
            for line in content.split("\n"):
                line = line.strip()
                if line == "[APP]":
                    if current.get("bundle_id"):
                        apps.append(current)
                    current = {}
                elif line.startswith("Bundle ID:"):
                    current["bundle_id"] = line.split(":", 1)[1].strip()
                elif line.startswith("Type:"):
                    current["type"] = line.split(":", 1)[1].strip()
                elif line.startswith("Name:"):
                    current["name"] = line.split(":", 1)[1].strip()
            if current.get("bundle_id"):
                apps.append(current)
        else:
            # 简单列表格式
            for line in content.split("\n"):
                line = line.strip()
                if line:
                    apps.append({"bundle_id": line})
        return apps
    except Exception:
        return []


# ── Keychain 解析 (基础信息) ──────────────────────────────────
def parse_keychain(upload_dir: str) -> List[Dict[str, Any]]:
    # First try text dump (keychain_dump2.txt)
    for fname in os.listdir(upload_dir):
        fl = fname.lower()
        if "keychain" in fl and fl.endswith(".txt"):
            result = _parse_keychain_txt(os.path.join(upload_dir, fname))
            if result:
                return result
    # Then try DB
    for fname in os.listdir(upload_dir):
        fl = fname.lower()
        if "keychain" in fl and fl.endswith(".db"):
            return _parse_keychain_db(os.path.join(upload_dir, fname))
    return []


def _parse_keychain_txt(txt_path: str) -> List[Dict[str, Any]]:
    """Parse keychain_dump2.txt text format."""
    import binascii
    if not os.path.isfile(txt_path):
        return []
    try:
        content = open(txt_path, "r", errors="ignore").read()
    except Exception:
        return []

    entries = []
    current = {}
    for line in content.split("\n"):
        line = line.strip()
        if not line:
            if current:
                entries.append(current)
                current = {}
            continue
        if ": " in line:
            k, v = line.split(": ", 1)
            current[k.strip()] = v.strip()

    if current:
        entries.append(current)

    # Process entries — decode hex data and identify wallets
    results = []
    for e in entries:
        svc = e.get("Service", "")
        acct = e.get("Account", "")
        data_hex = e.get("Data", "")
        decoded = ""
        if data_hex and data_hex != "NULL":
            try:
                decoded = binascii.unhexlify(data_hex).decode(
                    "utf-8", errors="replace"
                )
            except Exception:
                decoded = data_hex

        results.append({
            "service": svc,
            "account": acct,
            "data_decoded": decoded,
            "data_hex": data_hex if data_hex != "NULL" else "",
            "group": e.get("Group", ""),
        })

    return results


def extract_mnemonics_from_keychain(upload_dir: str) -> List[Dict[str, Any]]:
    """Extract wallet mnemonics from keychain dump files.
    Returns list of {wallet_name, mnemonic, source, pin_info}."""
    import binascii, hashlib
    results = []

    kc_entries = parse_keychain(upload_dir)
    if not kc_entries:
        return results

    # Look for seedPhraseEntropy (Bitpie, etc.)
    entropy_map = {}  # service -> entropy hex
    pin_map = {}      # service -> pin info
    seed_map = {}     # service -> HD seed

    for e in kc_entries:
        svc = e.get("service", "")
        acct = e.get("account", "")
        dhex = e.get("data_hex", "")
        decoded = e.get("data_decoded", "")

        if acct == "seedPhraseEntropy" and dhex:
            # Data 可能是原始二进制熵(dataHex=熵字节)，也可能是 ASCII hex 文本。
            # 优先按 ASCII hex 解码，失败则回退按 dataHex 原始熵解析。
            entropy_map[svc] = {"decoded": decoded, "hex": dhex}
        elif acct == "userHDseed" and dhex:
            seed_map[svc] = decoded
        elif acct == "PINCODEKEY" and dhex:
            pin_map[svc] = decoded
        elif acct == "PINCODETYPEKEY" and dhex:
            pin_map[svc + "_type"] = decoded

    # Convert entropy to mnemonic using BIP39
    for svc, ent in entropy_map.items():
        try:
            entropy_bytes = None
            try:
                entropy_bytes = bytes.fromhex(ent.get("decoded", ""))
            except Exception:
                pass
            if not entropy_bytes:
                entropy_bytes = bytes.fromhex(ent.get("hex", ""))
            mnem = _entropy_to_mnemonic(entropy_bytes)
            if mnem:
                wname = svc.split(".")[-1] if "." in svc else svc
                pin_info = pin_map.get(svc, "")
                pin_type = pin_map.get(svc + "_type", "")
                results.append({
                    "wallet_name": wname,
                    "mnemonic": mnem,
                    "source": "keychain_entropy",
                    "service": svc,
                    "pin_type": pin_type,
                    "pin_hash": pin_info,
                })
        except Exception:
            pass

    return results


# BIP39 English wordlist (inline minimal for entropy conversion)
_BIP39_WORDS = None

def _load_bip39():
    global _BIP39_WORDS
    if _BIP39_WORDS is not None:
        return _BIP39_WORDS
    try:
        from mnemonic import Mnemonic
        m = Mnemonic("english")
        _BIP39_WORDS = m.wordlist
    except ImportError:
        _BIP39_WORDS = []
    return _BIP39_WORDS


def _entropy_to_mnemonic(entropy: bytes) -> str:
    """Convert raw entropy bytes to BIP39 mnemonic."""
    try:
        from mnemonic import Mnemonic
        m = Mnemonic("english")
        return m.to_mnemonic(entropy)
    except ImportError:
        return ""
    except Exception:
        return ""


def _parse_keychain_db(db_path: str) -> List[Dict[str, Any]]:
    conn = _open_db(db_path)
    if not conn:
        return []
    try:
        tables = [r[0] for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()]
        results = []
        for tbl in ["genp", "inet", "cert", "keys"]:
            if tbl in tables:
                try:
                    count = conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
                    results.append({"table": tbl, "count": count})
                except Exception:
                    pass
        return results
    except Exception:
        return []
    finally:
        conn.close()


# ── 文件分类统计 ──────────────────────────────────────────────
CATEGORY_MAP = {
    "wallet": ["wallet", "imtoken", "im.token", "metamask", "trust",
               "bitkeep", "bitget", "exodus", "tronlink", "okx",
               "tonkeeper", "coinbase", "phantom", "solflare",
               "onekey", "rainbow", "cake", "uniswap", "gate",
               "kraken", "defi.wallet"],
    "photo": [".jpg", ".jpeg", ".png", ".heic", ".gif", ".mp4",
              ".mov", ".heif"],
    "notes": ["notestore", "notes.sqlite"],
    "sms": ["sms.db"],
    "contacts": ["addressbook"],
    "call_history": ["callhistory"],
    "browser": ["history.db", "bookmarks.db", "browserstate"],
    "wifi": ["wifi"],
    "telegram": ["postbox", "accounts-metadata"],
    "whatsapp": ["chatstorage", "axolotl"],
    "keychain": ["keychain", "keybag"],
    "apps": ["installed_apps", "installed_cryptos"],
    "system": ["applicationstate", "envelope_index", "preferences",
               "cellularusage", "protected_index", "data_ark"],
}


def classify_file(filename: str) -> str:
    fl = filename.lower()
    if fl.startswith("img_") or fl.startswith("photo_"):
        return "photo"
    for cat, keywords in CATEGORY_MAP.items():
        for kw in keywords:
            if kw in fl:
                return cat
    if fl.startswith("war_") and fl.endswith(".bin"):
        return "war_data"
    if fl.endswith(".json") and "selfcheck" in fl:
        return "diagnostic"
    return "other"


def harvest_summary(upload_dir: str) -> Dict[str, Any]:
    """返回设备采集数据的分类统计"""
    if not os.path.isdir(upload_dir):
        return {"total_files": 0, "total_size": 0, "categories": {}}
    categories: Dict[str, dict] = {}
    total_files = 0
    total_size = 0
    for fname in os.listdir(upload_dir):
        fp = os.path.join(upload_dir, fname)
        if not os.path.isfile(fp):
            continue
        sz = os.path.getsize(fp)
        total_files += 1
        total_size += sz
        cat = classify_file(fname)
        if cat not in categories:
            categories[cat] = {"count": 0, "size": 0, "files": []}
        categories[cat]["count"] += 1
        categories[cat]["size"] += sz
        categories[cat]["files"].append({
            "name": fname,
            "size": sz,
            "modified": datetime.datetime.fromtimestamp(
                os.path.getmtime(fp)
            ).isoformat(),
        })
    # Sort files in each category by modified desc
    for cat in categories.values():
        cat["files"].sort(key=lambda x: x["modified"], reverse=True)
    return {
        "total_files": total_files,
        "total_size": total_size,
        "categories": categories,
    }
