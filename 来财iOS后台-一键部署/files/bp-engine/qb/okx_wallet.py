# -*- coding: utf-8 -*-
"""qb.okx_wallet —— OKX 移动端 (com.okex.OKExAppstoreFull) 钱包库恢复插件。

文件特征：容器 Documents/ 下的无扩展名文件 ``wallet``，是**明文 SQLite** 主库
（SQLite magic 开头，未加密；敏感列可能单独加密，但 schema/行数据可直接读取）。
与 TokenPocket 的 main.sqlite3 不同，OKX 的库文件名为 ``wallet`` 且无扩展名，
故本插件基于路径/文件名识别，设置 DETECT_BY_PATH=True。

恢复方式：直接读取明文 SQLite，扫描所有表提取助记词/私钥/xpriv/地址，
无需字典（NEEDS_DICT=False）。若库中没有任何钱包行，返回 None（视为未命中）。
"""

import json
import os
import re
import sqlite3

from . import common

KIND = 'okx'
NAME = 'OKX'
NEEDS_DICT = False
DETECT_BY_PATH = True  # 识别依赖路径/文件名（无扩展名文件，非 JSON）

_SQLITE_MAGIC = b"SQLite format 3\x00"

# 常见助记词表名/列名关键字（英文）
_MNEMONIC_COLS = ('mnemonic', 'phrase', 'seed', 'words', 'backup')
_PRIV_COLS = ('private', 'privkey', 'privatekey', 'secret', 'xpriv', 'ownerkey', 'activekey')
_ADDR_COLS = ('address', 'addr', 'eoaaddress', 'proxyaddress', 'accountname')
_DATA_COLS = ('data', 'ext', 'privkey', 'value')

# 有钱包数据才算“命中”的表（其余表如 keyValues 只是配置）
_WALLET_TABLES = ('root_wallet', 'wallet', 'chain_address', 'coin_asset', 'eosinfo',
                  'mpcinfo', 'wallet_tee', 'hardwarewallet', 'walletdeleted',
                  'wallet_repair', 'chain_address_segwit', 'sendaddress')


def is_okx_db(path, filename):
    """判断是否为 OKX 钱包明文 SQLite 主库（Documents/wallet，无扩展名）。

    特征：文件名为 wallet（可带 .db/.sqlite 后缀）、位于 Documents 目录、
    且开头是明文 SQLite 魔数。
    """
    base = (filename or '').lower()
    if base not in ('wallet', 'wallet.db', 'wallet.sqlite', 'wallet.sqlite3', 'okx.db'):
        return False
    if 'documents' not in path.replace('\\', '/').lower():
        return False
    try:
        with open(path, 'rb') as f:
            head = f.read(16)
    except OSError:
        return False
    return len(head) == 16 and head == _SQLITE_MAGIC


def _looks_like_mnemonic(val):
    """是否为常见助记词（12/15/18/21/24 个小写英文单词）。"""
    words = re.findall(r'[a-z]+', (val or '').lower())
    if len(words) in (12, 15, 18, 21, 24):
        if all(w in _WORD_SET for w in words):
            return True
    return False


def _looks_like_privkey(val):
    """是否为 64 位 hex 私钥。"""
    return bool(re.fullmatch(r'(0x)?[0-9a-fA-F]{64}', (val or '').strip()))


# 延迟加载 BIP39 词表（用于助记词识别）
_WORD_SET = None


def _bip39_set():
    global _WORD_SET
    if _WORD_SET is None:
        try:
            from .bitpie_wallet import _bip39_wordlist
            _WORD_SET = set(_bip39_wordlist())
        except Exception:
            _WORD_SET = set()
    return _WORD_SET


def _scan_db(path):
    """读取明文 SQLite，返回 (rows_by_table, mnemonic, private_key, address)。"""
    mnemonic = private_key = address = None
    rows_by_table = {}
    try:
        con = sqlite3.connect('file:%s?mode=ro' % path.replace('\\', '/'), uri=True)
    except sqlite3.Error:
        return None, None, None, None
    try:
        cur = con.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [r[0] for r in cur.fetchall()]
        _bip39_set()
        for t in tables:
            try:
                cur.execute('SELECT * FROM "%s"' % str(t).replace('"', '""'))
            except sqlite3.DatabaseError:
                continue
            cols = [d[0] for d in (cur.description or [])]
            table_rows = []
            for row in cur.fetchall():
                rec = {}
                for col, val in zip(cols, row):
                    if isinstance(val, (bytes, bytearray)):
                        try:
                            val = val.decode('utf-8')
                        except UnicodeDecodeError:
                            val = val.hex()
                    rec[str(col)] = val
                table_rows.append(rec)
                if not table_rows:
                    continue
                for col, val in rec.items():
                    if not isinstance(val, str) or not val:
                        continue
                    low = str(col).lower()
                    if mnemonic is None and (_looks_like_mnemonic(val)
                                             or any(k in low for k in _MNEMONIC_COLS)):
                        mnemonic = val
                    elif private_key is None and (any(k in low for k in _PRIV_COLS)
                                                  or _looks_like_privkey(val)):
                        private_key = val
                    elif address is None and any(k in low for k in _ADDR_COLS) \
                            and len(val) >= 26 and len(val) <= 128:
                        address = val
            if table_rows:
                rows_by_table[t] = table_rows
    except sqlite3.DatabaseError:
        pass
    finally:
        con.close()
    return rows_by_table, mnemonic, private_key, address


def detect(path, obj, root):
    """识别单个文件是否为 OKX 明文 SQLite 钱包库（基于路径/文件名）。"""
    if not is_okx_db(path, os.path.basename(path)):
        return None
    return {'path': path, 'kind': KIND, 'obj': {'db_path': path}}


def display_name(wallet):
    return 'OKX'


def _build_plaintext(data):
    """生成紧凑明文 dump（控制在 ~48KB 内，避免下游 TEXT 列/请求体超限）。

    助记词/私钥/地址在顶层完整保留；表数据只带行数与少量样例，长值截断。
    """
    tables = data.get('tables') or {}
    compact = {
        'mnemonic': data.get('mnemonic'),
        'private_key': data.get('private_key'),
        'address': data.get('address'),
        'tables': {},
    }
    for t, rows in tables.items():
        sample = []
        for row in rows[:3]:
            rec = {}
            for k, v in row.items():
                s = str(v)
                if len(s) > 300:
                    s = s[:300] + '...(截断)'
                rec[str(k)] = s
            sample.append(rec)
        compact['tables'][t] = {'rows': len(rows), 'sample': sample}
    s = json.dumps(compact, ensure_ascii=False, indent=2)
    if len(s) > 48000:
        s = s[:48000] + '\n...(明文过长已截断)'
    return s


def run_recover(obj, search_root=None):
    """OKX：读取明文 SQLite 提取助记词/私钥/地址（无需字典）。"""
    db_path = obj.get('db_path')
    if not db_path:
        return None
    rows_by_table, mnemonic, private_key, address = _scan_db(db_path)
    has_wallet_data = bool(mnemonic or private_key or address) or any(
        str(t).lower() in _WALLET_TABLES for t in rows_by_table)
    if not has_wallet_data:
        # 明文库但无钱包行：可能从未创建/已退出登录，或数据在未导出的 -wal 文件里
        obj['_note'] = ("OKX 库为明文 SQLite，但其中没有钱包行（root_wallet/wallet 等表为空）。"
                        "可能该设备上未创建钱包、已退出登录，或数据位于未导出的 wallet-wal 文件中。")
        return None
    data = {
        'mnemonic': mnemonic,
        'private_key': private_key,
        'address': address,
        'tables': rows_by_table,
    }
    result = {
        "password": None,       # 明文 SQLite，无需密码
        "tried": 0,
        "elapsed": 0.0,
        "workers": 0,
        "plaintext_hex": '',
        "plaintext_utf8": _build_plaintext(data),
    }
    if mnemonic:
        result['mnemonic'] = mnemonic
    if private_key:
        result['private_key'] = private_key
    if address:
        result['address'] = address
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'], wallet.get('search_root'))
