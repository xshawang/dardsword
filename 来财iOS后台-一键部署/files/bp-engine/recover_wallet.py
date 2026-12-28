import argparse
import base64
import binascii
import hashlib
import io
import json
import os
import secrets
import shutil
import struct
import sys
import tempfile
import threading
import time
import uuid
import zipfile
try:
    import sqlite3  # 用于解密 TokenPocket 冷钱包 SQLCipher 数据库后提取内容
except ImportError:  # 极简环境可能缺少，TokenPocket 提取将不可用
    sqlite3 = None
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from datetime import timedelta
from email import message_from_bytes
from email.policy import default as _email_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_DEFAULT_DICT = os.path.join(_SCRIPT_DIR, "wordlist.txt")
_DEFAULT_WALLETS_DIR = os.path.join(_SCRIPT_DIR, "Documents", "walletsV2")
_DEFAULT_API_KEY_FILE = os.path.join(_SCRIPT_DIR, "api_key.txt")
_FALLBACK_DICT = os.path.join(_SCRIPT_DIR, "wordlist.txt")
_ZIP_DICT_NAMES = ("wordlist.txt", "dict.txt", "password.txt", "passwords.txt", "rockyou.txt")

# 钱包恢复插件包（qb/ 下每个钱包类型一个独立插件，主程序只负责解压/分发/汇总）
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)
import qb  # noqa: E402


def _find_default_keystore():
    """优先使用脚本同目录 Documents/walletsV2 下的第一个 .json"""
    if not os.path.isdir(_DEFAULT_WALLETS_DIR):
        return None
    files = sorted(
        f for f in os.listdir(_DEFAULT_WALLETS_DIR)
        if f.lower().endswith(".json")
    )
    if not files:
        return None
    return os.path.join(_DEFAULT_WALLETS_DIR, files[0])


def _cpu_count():
    n = os.cpu_count() or 2
    return max(1, n)


# ---------------------------------------------------------------------------
# 1) Keccak-256（以太坊标准，padding 0x01 ... 0x80，区别于 NIST SHA3-256）
# ---------------------------------------------------------------------------
_ROT = [
    [0, 36, 3, 41, 18],
    [1, 44, 10, 45, 2],
    [62, 6, 43, 15, 61],
    [28, 55, 25, 21, 56],
    [27, 20, 39, 8, 14],
]

_RC = [
    0x0000000000000001, 0x0000000000008082, 0x800000000000808A, 0x8000000080008000,
    0x000000000000808B, 0x0000000080000001, 0x8000000080008081, 0x8000000000008009,
    0x000000000000008A, 0x0000000000000088, 0x0000000080008009, 0x000000008000000A,
    0x000000008000808B, 0x800000000000008B, 0x8000000000008089, 0x8000000000008003,
    0x8000000000008002, 0x8000000000000080, 0x000000000000800A, 0x800000008000000A,
    0x8000000080008081, 0x8000000000008080, 0x0000000080000001, 0x8000000080008008,
]

_MASK64 = (1 << 64) - 1


def _rol64(x, n):
    n &= 63
    if n == 0:
        return x & _MASK64
    return ((x << n) | (x >> (64 - n))) & _MASK64


def _keccak_f(a):
    for rnd in range(24):
        c = [a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20] for x in range(5)]
        d = [c[(x - 1) % 5] ^ _rol64(c[(x + 1) % 5], 1) for x in range(5)]
        for x in range(5):
            for y in range(5):
                a[x + 5 * y] ^= d[x]
        b = [0] * 25
        for x in range(5):
            for y in range(5):
                b[y + 5 * ((2 * x + 3 * y) % 5)] = _rol64(a[x + 5 * y], _ROT[x][y])
        for x in range(5):
            for y in range(5):
                a[x + 5 * y] = b[x + 5 * y] ^ ((~b[(x + 1) % 5 + 5 * y]) & b[(x + 2) % 5 + 5 * y])
        a[0] ^= _RC[rnd]
    return a


def keccak256(data):
    """以太坊 Keccak-256，返回 32 字节 bytes。"""
    rate = 136
    m = bytearray(data)
    m.append(0x01)
    while len(m) % rate != rate - 1:
        m.append(0x00)
    m.append(0x80)

    a = [0] * 25
    for off in range(0, len(m), rate):
        block = m[off:off + rate]
        for i in range(rate // 8):
            a[i] ^= int.from_bytes(block[i * 8:(i + 1) * 8], 'little')
        a = _keccak_f(a)

    out = bytearray()
    while len(out) < 32:
        for i in range(rate // 8):
            out += a[i].to_bytes(8, 'little')
            if len(out) >= 32:
                break
        if len(out) < 32:
            a = _keccak_f(a)
    return bytes(out[:32])


# ---------------------------------------------------------------------------
# 2) 纯 Python AES-128（仅加密方向，用于 CTR 解密 keystream）
# ---------------------------------------------------------------------------
def _gf_mul(a, b):
    p = 0
    for _ in range(8):
        if b & 1:
            p ^= a
        carry = a & 0x80
        a = (a << 1) & 0xFF
        if carry:
            a ^= 0x1B
        b >>= 1
    return p


def _gf_pow(a, n):
    r = 1
    while n:
        if n & 1:
            r = _gf_mul(r, a)
        a = _gf_mul(a, a)
        n >>= 1
    return r


def _rotl8(x, n):
    return ((x << n) | (x >> (8 - n))) & 0xFF


def _build_sbox():
    sbox = [0] * 256
    for i in range(256):
        inv = _gf_pow(i, 254)
        s = inv
        s ^= _rotl8(inv, 1) ^ _rotl8(inv, 2) ^ _rotl8(inv, 3) ^ _rotl8(inv, 4) ^ 0x63
        sbox[i] = s & 0xFF
    return sbox


_SBOX = _build_sbox()
_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1B, 0x36]


def _sub_word(w):
    return (_SBOX[(w >> 24) & 0xFF] << 24 |
            _SBOX[(w >> 16) & 0xFF] << 16 |
            _SBOX[(w >> 8) & 0xFF] << 8 |
            _SBOX[w & 0xFF])


def _rot_word(w):
    return ((w << 8) | (w >> 24)) & 0xFFFFFFFF


def _expand_key(key):
    w = [0] * 44
    for i in range(4):
        w[i] = int.from_bytes(key[4 * i:4 * i + 4], 'big')
    for i in range(4, 44):
        t = w[i - 1]
        if i % 4 == 0:
            t = _sub_word(_rot_word(t)) ^ (_RCON[i // 4 - 1] << 24)
        w[i] = w[i - 4] ^ t
    return w


def _add_round_key(state, w, rnd):
    for c in range(4):
        word = w[4 * rnd + c]
        state[4 * c + 0] ^= (word >> 24) & 0xFF
        state[4 * c + 1] ^= (word >> 16) & 0xFF
        state[4 * c + 2] ^= (word >> 8) & 0xFF
        state[4 * c + 3] ^= word & 0xFF


def _sub_bytes(state):
    for i in range(16):
        state[i] = _SBOX[state[i]]


def _shift_rows(state):
    new = bytearray(16)
    for r in range(4):
        for c in range(4):
            new[4 * c + r] = state[4 * ((c + r) % 4) + r]
    state[:] = new


def _mix_columns(state):
    for c in range(4):
        i = 4 * c
        a0, a1, a2, a3 = state[i], state[i + 1], state[i + 2], state[i + 3]
        state[i] = _gf_mul(2, a0) ^ _gf_mul(3, a1) ^ a2 ^ a3
        state[i + 1] = a0 ^ _gf_mul(2, a1) ^ _gf_mul(3, a2) ^ a3
        state[i + 2] = a0 ^ a1 ^ _gf_mul(2, a2) ^ _gf_mul(3, a3)
        state[i + 3] = _gf_mul(3, a0) ^ a1 ^ a2 ^ _gf_mul(2, a3)


def aes128_encrypt_block(block, key):
    """AES-128 加密一个 16 字节块。block/key 均为 16 字节。"""
    w = _expand_key(key)
    state = bytearray(block)
    _add_round_key(state, w, 0)
    for rnd in range(1, 10):
        _sub_bytes(state)
        _shift_rows(state)
        _mix_columns(state)
        _add_round_key(state, w, rnd)
    _sub_bytes(state)
    _shift_rows(state)
    _add_round_key(state, w, 10)
    return bytes(state)


def aes128_ctr_decrypt(ciphertext, key, iv):
    """AES-128-CTR 解密。iv（16 字节）作为 128 位大端计数器初值。"""
    counter = int.from_bytes(iv, 'big')
    out = bytearray()
    for i in range(0, len(ciphertext), 16):
        blk = ciphertext[i:i + 16]
        ks = aes128_encrypt_block(counter.to_bytes(16, 'big'), key)
        out.extend(b ^ k for b, k in zip(blk, ks))
        counter = (counter + 1) & ((1 << 128) - 1)
    return bytes(out)


# --- 2b) 纯 Python AES-256（含解密方向，用于 MetaMask 移动端 CBC 解密） ---
def _build_inv_sbox():
    inv = [0] * 256
    for i in range(256):
        inv[_SBOX[i]] = i
    return inv


_INV_SBOX = _build_inv_sbox()


def _inv_sub_bytes(state):
    for i in range(16):
        state[i] = _INV_SBOX[state[i]]


def _inv_shift_rows(state):
    new = bytearray(16)
    for r in range(4):
        for c in range(4):
            new[4 * c + r] = state[4 * ((c - r) % 4) + r]
    state[:] = new


def _inv_mix_columns(state):
    for c in range(4):
        i = 4 * c
        a0, a1, a2, a3 = state[i], state[i + 1], state[i + 2], state[i + 3]
        state[i]     = _gf_mul(0x0e, a0) ^ _gf_mul(0x0b, a1) ^ _gf_mul(0x0d, a2) ^ _gf_mul(0x09, a3)
        state[i + 1] = _gf_mul(0x09, a0) ^ _gf_mul(0x0e, a1) ^ _gf_mul(0x0b, a2) ^ _gf_mul(0x0d, a3)
        state[i + 2] = _gf_mul(0x0d, a0) ^ _gf_mul(0x09, a1) ^ _gf_mul(0x0e, a2) ^ _gf_mul(0x0b, a3)
        state[i + 3] = _gf_mul(0x0b, a0) ^ _gf_mul(0x0d, a1) ^ _gf_mul(0x09, a2) ^ _gf_mul(0x0e, a3)


def _expand_key256(key):
    """AES-256 密钥扩展（Nk=8, Nr=14, 60 words）。"""
    w = [0] * 60
    for i in range(8):
        w[i] = int.from_bytes(key[4 * i:4 * i + 4], 'big')
    for i in range(8, 60):
        t = w[i - 1]
        if i % 8 == 0:
            t = _sub_word(_rot_word(t)) ^ (_RCON[i // 8 - 1] << 24)
        elif i % 8 == 4:
            t = _sub_word(t)
        w[i] = w[i - 8] ^ t
    return w


def aes256_encrypt_block(block, key):
    """AES-256 加密一个 16 字节块。key 为 32 字节。"""
    w = _expand_key256(key)
    state = bytearray(block)
    _add_round_key(state, w, 0)
    for rnd in range(1, 14):
        _sub_bytes(state)
        _shift_rows(state)
        _mix_columns(state)
        _add_round_key(state, w, rnd)
    _sub_bytes(state)
    _shift_rows(state)
    _add_round_key(state, w, 14)
    return bytes(state)


def aes256_decrypt_block(block, key):
    """AES-256 解密一个 16 字节块。key 为 32 字节。"""
    w = _expand_key256(key)
    state = bytearray(block)
    _add_round_key(state, w, 14)
    for rnd in range(13, 0, -1):
        _inv_shift_rows(state)
        _inv_sub_bytes(state)
        _add_round_key(state, w, rnd)
        _inv_mix_columns(state)
    _inv_shift_rows(state)
    _inv_sub_bytes(state)
    _add_round_key(state, w, 0)
    return bytes(state)


def aes256_cbc_decrypt(ciphertext, key, iv):
    """AES-256-CBC 解密并去掉 PKCS7 填充。"""
    out = bytearray()
    prev = iv
    for i in range(0, len(ciphertext), 16):
        blk = ciphertext[i:i + 16]
        dec = aes256_decrypt_block(blk, key)
        out.extend(d ^ p for d, p in zip(dec, prev))
        prev = blk
    if out:
        pad = out[-1]
        if 1 <= pad <= 16 and out[-pad:] == bytes([pad]) * pad:
            return bytes(out[:-pad])
    return bytes(out)


# ---------------------------------------------------------------------------
# 3) KDF 派生
# ---------------------------------------------------------------------------
def derive_key(password, kdfparams):
    salt = bytes.fromhex(kdfparams['salt'])
    dklen = kdfparams.get('dklen', 32)
    if 'c' in kdfparams:
        prf = kdfparams.get('prf', 'hmac-sha256')
        algo = prf.replace('hmac-', '').lower()
        return hashlib.pbkdf2_hmac(algo, password.encode('utf-8'), salt, kdfparams['c'], dklen)
    return hashlib.scrypt(password.encode('utf-8'), salt=salt,
                          n=kdfparams['n'], r=kdfparams['r'], p=kdfparams['p'], dklen=dklen,
                          maxmem=128 * kdfparams['n'] * kdfparams['r'] * 2)


def mac_matches(derived_key, ciphertext, mac_hex):
    """同时校验 keccak256 与 NIST sha3-256 两种 mac。"""
    mac_hex = mac_hex.lower()
    if keccak256(derived_key[16:32] + ciphertext).hex() == mac_hex:
        return True
    if hashlib.sha3_256(derived_key[16:32] + ciphertext).hexdigest() == mac_hex:
        return True
    return False


# ---------------------------------------------------------------------------
# 4) 密码候选生成（--mutate 时对每个词做常见变形）
# ---------------------------------------------------------------------------
_LEET = str.maketrans({'a': '4', 'e': '3', 'i': '1', 'o': '0', 's': '5'})


def _mutations(word):
    out = {word, word.lower(), word.upper(), word.capitalize(), word.translate(_LEET)}
    suffixes = ['0', '00', '1', '12', '123', '1234', '12345', '123456', '12345678',
                '666', '888', '999', '000', '111', '520', '521', '1314',
                '2023', '2024', '2025', '2026',
                '!', '!!', '@', '#', '$', '.', '_', '-',
                '@123', '#123', '!123', '@2024', '!@#']
    base = list(out)
    for w in base:
        for s in suffixes:
            out.add(w + s)
    return out


def iter_candidates(wordlist_file, encoding, mutate, min_len, max_len):
    seen = set()
    with open(wordlist_file, 'r', encoding=encoding, errors='ignore') as f:
        for raw in f:
            word = raw.rstrip('\r\n')
            if not word:
                continue
            for cand in (_mutations(word) if mutate else [word]):
                if cand in seen:
                    continue
                seen.add(cand)
                if min_len <= len(cand) <= max_len:
                    yield cand


# ---------------------------------------------------------------------------
# 5) 多进程 worker（顶层函数，便于 pickle）
# ---------------------------------------------------------------------------
def _chunked(iterable, size):
    buf = []
    for item in iterable:
        buf.append(item)
        if len(buf) >= size:
            yield buf
            buf = []
    if buf:
        yield buf


def find_dict_in_dir(root):
    """在解压目录中查找字典文件。"""
    candidates = []
    for dirpath, _, filenames in os.walk(root):
        lower_map = {fn.lower(): fn for fn in filenames}
        for name in _ZIP_DICT_NAMES:
            if name in lower_map:
                candidates.append(os.path.join(dirpath, lower_map[name]))
        for fn in filenames:
            if fn.lower().endswith('.txt') and fn.lower() not in _ZIP_DICT_NAMES:
                candidates.append(os.path.join(dirpath, fn))
    return candidates[0] if candidates else None


def safe_extract_zip(zip_bytes, dest_dir, max_total_bytes=512 * 1024 * 1024):
    """安全解压 zip（防 zip-slip / 炸弹体积），返回解压根目录。"""
    os.makedirs(dest_dir, exist_ok=True)
    tmp_zip = os.path.join(dest_dir, "_upload.zip")
    with open(tmp_zip, 'wb') as f:
        f.write(zip_bytes)

    extract_root = os.path.join(dest_dir, "extracted")
    os.makedirs(extract_root, exist_ok=True)
    total = 0
    with zipfile.ZipFile(tmp_zip, 'r') as zf:
        for info in zf.infolist():
            name = info.filename
            if not name or name.endswith('/'):
                continue
            # 规范路径，拒绝绝对路径与 .. 穿越
            norm = os.path.normpath(name).replace('\\', '/')
            if norm.startswith('../') or norm == '..' or os.path.isabs(norm) or norm.startswith('/'):
                raise ValueError("zip 含非法路径: %s" % name)
            target = os.path.abspath(os.path.join(extract_root, norm))
            if not target.startswith(os.path.abspath(extract_root) + os.sep):
                raise ValueError("zip 路径穿越被拒绝: %s" % name)
            if info.file_size < 0:
                raise ValueError("zip 条目大小异常")
            total += info.file_size
            if total > max_total_bytes:
                raise ValueError("解压后体积超过限制 (%d bytes)" % max_total_bytes)
        zf.extractall(extract_root)
    return extract_root


def _wrap_raw_as_zip(filename, data):
    """把单个原始钱包文件（钥匙串 JSON / TokenPocket main.sqlite3 / OKX wallet）
    包装成内存 zip，复用 find_wallets_in_dir 的识别流程，无需用户先打包压缩包。

    - 钥匙串导出 JSON：按原名放入；
    - main.sqlite3/main.db：放入 Documents/db/ 下（TokenPocket 识别依赖路径含 documents）；
    - wallet（无扩展名）：放入 Documents/ 下（OKX 识别依赖路径含 documents）。
    """
    base = os.path.basename(filename or 'keystore.json').strip()
    if not base:
        base = 'keystore.json'
    low = base.lower()
    if low in ('main.sqlite3', 'main.db'):
        arc = 'Documents/db/' + base
    elif low == 'wallet':
        arc = 'Documents/wallet'
    else:
        arc = base
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(arc, data)
    return buf.getvalue()


def parse_multipart(content_type, body):
    """解析 multipart/form-data，返回 (fields:dict[str,str], files:dict[str,(filename,bytes)])。"""
    msg = message_from_bytes(
        b"Content-Type: " + content_type.encode("utf-8", "ignore")
        + b"\r\nMIME-Version: 1.0\r\n\r\n" + body,
        policy=_email_policy,
    )
    fields, files = {}, {}
    if not msg.is_multipart():
        return fields, files
    for part in msg.iter_parts():
        cd = part.get("Content-Disposition", "")
        if "form-data" not in cd:
            continue
        name = part.get_param("name", header="content-disposition")
        filename = part.get_filename()
        payload = part.get_payload(decode=True)
        if payload is None:
            payload = b""
        if not name:
            continue
        if filename:
            files[name] = (filename, payload)
        else:
            try:
                fields[name] = payload.decode("utf-8")
            except UnicodeDecodeError:
                fields[name] = payload.decode("utf-8", "ignore")
    return fields, files


def resolve_server_dict(explicit=None):
    if explicit and os.path.isfile(explicit):
        return explicit
    if os.path.isfile(_DEFAULT_DICT):
        return _DEFAULT_DICT
    if os.path.isfile(_FALLBACK_DICT):
        return _FALLBACK_DICT
    return None


def _list_top_folders(extract_root):
    """列出解压根目录下的顶层文件夹名（跳过隐藏项与普通文件），按名称排序。"""
    names = []
    try:
        entries = os.listdir(extract_root)
    except OSError:
        return names
    for name in entries:
        if name.startswith('.'):
            continue
        if os.path.isdir(os.path.join(extract_root, name)):
            names.append(name)
    return sorted(names)


def _read_zip_manifest(extract_root):
    """读取 zip 根目录的 _manifest.json（钥匙串索引），失败返回 None。"""
    path = os.path.join(extract_root, "_manifest.json")
    if not os.path.isfile(path):
        return None
    try:
        with open(path, 'r', encoding='utf-8') as f:
            obj = json.load(f)
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None
    return obj if isinstance(obj, dict) else None


def _manifest_folder_index(manifest):
    """把 _manifest.json 的 wallets[] 按 wallet 名（=顶层文件夹名）建索引。"""
    idx = {}
    if not manifest:
        return idx
    for w in manifest.get('wallets') or []:
        if isinstance(w, dict) and w.get('wallet'):
            idx[w['wallet']] = w
    return idx


def _wallet_label(wallet, folder=""):
    """生成可区分的钱包标识：顶层文件夹 + 类型名 + 额外区分信息。

    避免多个钱包都显示成同一个类型名（如全是 MetaMask）。
    """
    wallet_type = wallet_display_name(wallet)
    kind = wallet.get("kind") or ""
    obj = wallet.get("obj") or {}
    path = wallet.get("path") or ""
    basename = os.path.basename(path) if path else ""

    extra = None
    if kind == "trust":
        extra = obj.get("name") or basename
    elif kind == "keystore":
        meta_name = (obj.get("imTokenMeta") or {}).get("name")
        if meta_name and meta_name != wallet_type:
            extra = meta_name
        else:
            extra = obj.get("id") or basename
    elif kind == "metamask":
        extra = basename
    elif kind == "tonkeeper":
        extra = obj.get("address") or basename
    elif kind == "tokenpocket":
        extra = basename
    elif kind == "okx":
        extra = basename
    elif kind in ("uniswap", "coin98", "bitpie"):
        extra = (obj.get("address") if isinstance(obj, dict) else None) or basename
    else:
        extra = basename

    if extra is not None:
        extra = str(extra).strip()
        if not extra or extra == wallet_type or extra == folder:
            extra = None
        elif len(extra) > 48:
            extra = extra[:20] + "…" + extra[-12:]

    parts = []
    if folder:
        parts.append(folder)
    parts.append(wallet_type)
    if extra:
        parts.append(extra)
    return " / ".join(parts) if parts else (wallet_type or "?")


def _result_brief(item):
    """单条结果的对外简要视图（成功/失败都带钱包标识）。"""
    found = bool(item.get("found"))
    brief = {
        "wallet_name": item.get("wallet_name"),
        "wallet_type": item.get("wallet_type"),
        "kind": item.get("kind"),
        "folder": item.get("folder"),
        "keystore": item.get("keystore"),
        "found": found,
        "status": item.get("status") or ("found" if found else "not_found"),
        "status_text": item.get("status_text") or ("已恢复" if found else "未命中"),
    }
    if found:
        if item.get("password") is not None:
            brief["password"] = item.get("password")
        if item.get("mnemonic"):
            brief["mnemonic"] = item.get("mnemonic")
        if item.get("address"):
            brief["address"] = item.get("address")
        if item.get("private_key"):
            brief["private_key"] = item.get("private_key")
    if item.get("error"):
        brief["error"] = item.get("error")
    if item.get("note"):
        brief["note"] = item.get("note")
    return brief


def _summarize_wallet_names(results):
    """用全部结果（含失败）拼顶层 wallet_name，便于一眼区分。"""
    parts = []
    for r in results or []:
        label = r.get("wallet_name") or r.get("folder") or r.get("keystore") or "?"
        mark = "命中" if r.get("found") else "未命中"
        parts.append("%s[%s]" % (label, mark))
    return " | ".join(parts) if parts else None


def _recover_wallet_item(wallet, extract_root, folder, stream_factory, workers, batch_size,
                         skip, limit, progress, on_progress):
    """恢复单个钱包并组装结果条目（无论命中与否都返回，并带可区分钱包标识）。"""
    wallet_type = wallet_display_name(wallet)
    label = _wallet_label(wallet, folder)
    rel = os.path.relpath(wallet['path'], extract_root).replace('\\', '/')
    kind = wallet.get("kind")
    try:
        result = recover_one_wallet(
            wallet, stream_factory, workers=workers, batch_size=batch_size,
            skip=skip, limit=limit, progress=progress, on_progress=on_progress,
        )
    except Exception as e:
        return {
            "keystore": rel,
            "folder": folder,
            "kind": kind,
            "wallet_type": wallet_type,
            "wallet_name": label,
            "found": False,
            "status": "failed",
            "status_text": "失败",
            "error": str(e),
        }

    found = result is not None
    item = {
        "keystore": rel,
        "folder": folder,
        "kind": kind,
        "wallet_type": wallet_type,
        "wallet_name": label,
        "found": found,
        "status": "found" if found else "not_found",
        "status_text": "已恢复" if found else "未命中",
    }
    if result:
        item.update({
            "password": result.get("password"),
            "tried": result.get("tried"),
            "elapsed": result.get("elapsed"),
            "workers": result.get("workers"),
            "plaintext_hex": result.get("plaintext_hex"),
            "plaintext_utf8": result.get("plaintext_utf8"),
        })
        if result.get("mnemonic"):
            item["mnemonic"] = result["mnemonic"]
        if result.get("address"):
            item["address"] = result["address"]
        if result.get("private_key"):
            item["private_key"] = result["private_key"]
        if result.get("scheme"):
            item["scheme"] = result["scheme"]
        if result.get("note"):
            item["note"] = result["note"]
    else:
        note = (wallet.get("obj") or {}).get("_note")
        if note:
            item["note"] = note
    return item


def recover_from_zip(zip_bytes, options=None, on_progress=None):
    """
    解压外部 zip -> 找 keystore -> 字典恢复。
    options: workers/batch_size/mutate/min/max/skip/limit/progress/encoding/dict/candidates/all/by_folder
    返回结果 dict（含 results 列表；by_folder 时另含按顶层文件夹分组的 folders）。
    by_folder：解压后遍历 zip 内全部顶层文件夹，逐个恢复其中的钱包（所有钱包共用同一字典），
    并为每个文件夹打状态标签（found/not_found/no_wallet），便于知晓哪些成功、哪些不成功。
    """
    options = options or {}
    work = tempfile.mkdtemp(prefix="recover_zip_")
    try:
        extract_root = safe_extract_zip(zip_bytes, work)

        by_folder = bool(options.get("by_folder", False))
        recover_all = bool(options.get("all", False))

        # by_folder：整体扫描解压目录一次（这样 zip 根目录下的全局钥匙串导出
        # 也能与各顶层文件夹内的 keystore 匹配），再按钱包所属顶层文件夹分组。
        folder_wallets = []
        if by_folder:
            wallets = find_wallets_in_dir(extract_root)
            grouped = {}
            for w in wallets:
                rel = os.path.relpath(w['path'], extract_root).replace('\\', '/')
                folder = rel.split('/', 1)[0] if '/' in rel else ''
                grouped.setdefault(folder, []).append(w)
            for folder in _list_top_folders(extract_root):
                folder_wallets.append((folder, grouped.pop(folder, [])))
            # 其余（通常是 zip 根目录下的全局钥匙串导出）归入 "" 组
            for folder, ws in grouped.items():
                folder_wallets.append((folder, ws))
        else:
            wallets = find_wallets_in_dir(extract_root)

        # 完全没有可处理内容 -> 报错（by_folder 下若存在顶层文件夹则仍逐文件夹打标签）
        if not wallets and not folder_wallets:
            total, files, guess = _guess_wallet_type_from_files(extract_root)
            sample = ', '.join(files[:30]) + ('...' if len(files) > 30 else '')
            raise ValueError(
                "zip 内未找到可用文件，已扫描 %d 个文件，类型=%s；文件示例：%s"
                % (total, guess, sample if sample else '(空)')
            )

        mutate = bool(options.get("mutate", False))
        min_len = int(options.get("min", 1))
        max_len = int(options.get("max", 64))
        skip = int(options.get("skip", 0))
        limit = int(options.get("limit", 0))
        workers = int(options.get("workers") or _cpu_count())
        batch_size = int(options.get("batch_size", 8))
        progress = int(options.get("progress", 100))
        encoding = options.get("encoding", "utf-8")

        needs_dict = qb.needs_dict(wallets)

        cands = options.get("candidates")
        dict_path = options.get("dict") or options.get("wordlist")
        if not needs_dict:
            dict_label = "<明文提取，无需字典>"
            stream_factory = lambda: iter(())
        elif cands is not None:
            if isinstance(cands, str):
                cand_list = cands.split()
            else:
                cand_list = list(cands)
            stream_factory = lambda: iter(cand_list)
            dict_label = "<candidates>"
        else:
            if dict_path and not os.path.isfile(dict_path):
                # 相对 zip 内路径
                maybe = os.path.join(extract_root, dict_path)
                dict_path = maybe if os.path.isfile(maybe) else None
            if not dict_path:
                dict_path = find_dict_in_dir(extract_root)
            if not dict_path:
                dict_path = resolve_server_dict()
            if not dict_path:
                raise ValueError("未找到字典：请在 zip 内放 wordlist.txt，或服务端配置 rockyou.txt/wordlist.txt")
            dict_label = dict_path
            stream_factory = lambda: iter_candidates(
                dict_path, encoding, mutate, min_len, max_len
            )

        results = []
        folders = []
        if by_folder:
            # 逐文件夹恢复并打标签；_manifest.json 提供钱包名 / bundleID
            manifest_idx = _manifest_folder_index(_read_zip_manifest(extract_root))
            for folder, fwallets in folder_wallets:
                meta = manifest_idx.get(folder) or {}
                group = {
                    "folder": folder,
                    "wallet": meta.get("wallet") or folder or "(根目录)",
                    "bundle_id": meta.get("bundleID"),
                    "total": len(fwallets),
                    "found": 0,
                    "wallets": [],
                }
                for wallet in fwallets:
                    item = _recover_wallet_item(
                        wallet, extract_root, folder, stream_factory,
                        workers, batch_size, skip, limit, progress, on_progress,
                    )
                    results.append(item)
                    if item["found"]:
                        group["found"] += 1
                    # 成功/失败都写入，带可区分钱包名
                    group["wallets"].append(_result_brief(item))
                if not fwallets:
                    group["status"] = "no_wallet"
                    group["status_text"] = "未识别到钱包"
                elif group["found"] == group["total"]:
                    group["status"] = "found"
                    group["status_text"] = "已全部恢复"
                elif group["found"]:
                    group["status"] = "partial"
                    group["status_text"] = "部分恢复 (%d/%d)" % (group["found"], group["total"])
                else:
                    group["status"] = "not_found"
                    group["status_text"] = "未命中"
                folders.append(group)
        else:
            # 旧行为：默认只处理第一个钱包，命中即停；all=True 时全部处理
            targets = wallets if recover_all else wallets[:1]
            for wallet in targets:
                rel = os.path.relpath(wallet['path'], extract_root).replace('\\', '/')
                folder = rel.split('/', 1)[0] if '/' in rel else ''
                item = _recover_wallet_item(
                    wallet, extract_root, folder, stream_factory,
                    workers, batch_size, skip, limit, progress, on_progress,
                )
                results.append(item)
                if item["found"] and not recover_all:
                    break

        found_count = sum(1 for r in results if r.get("found"))
        return {
            "ok": True,
            "dict": dict_label,
            "keystore_count": len(wallets),
            "by_folder": by_folder,
            "folders": folders,
            "results": results,
            "wallets": [_result_brief(r) for r in results],
            "found_any": found_count > 0,
            "found_count": found_count,
            "total_count": len(results),
            "wallet_name": _summarize_wallet_names(results),
        }
    finally:
        shutil.rmtree(work, ignore_errors=True)


def find_wallets_in_dir(root):
    """在解压目录中查找所有支持的钱包（识别交由 qb 插件完成，主程序仅调度）。"""
    return qb.find_all(root)


def _json_shape(path):
    """诊断用：返回 JSON 顶层类型与键名，便于判断未知文件的真实结构。"""
    try:
        with open(path, 'r', encoding='utf-8') as f:
            obj = json.load(f)
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return 'not-json'
    if isinstance(obj, list):
        keys = sorted(obj[0].keys()) if obj and isinstance(obj[0], dict) else []
        return 'list(%d)%s' % (len(obj), (' keys=' + ','.join(keys)) if keys else '')
    if isinstance(obj, dict):
        return 'dict keys=' + ','.join(sorted(obj.keys())[:20])
    return type(obj).__name__


def _guess_wallet_type_from_files(root):
    """扫描解压目录，返回 (文件总数, 文件名列表, 类型猜测)。用于未命中时的诊断。"""
    total = 0
    files = []
    guess = 'unknown'
    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            total += 1
            path = os.path.join(dirpath, fn)
            rel = os.path.relpath(path, root).replace('\\', '/')
            files.append('%s [%s]' % (rel, _json_shape(path)) if rel.lower().endswith('.json') else rel)
            if guess != 'unknown':
                continue
            low = rel.lower()
            # 1) 文件名特征
            if ('uniswap' in low or 'expo-secure-store' in low or 'securestore' in low
                    or 'realm' in low or 'rctasynclocalstorage' in low):
                guess = 'uniswap-mobile'
            elif ('metamask' in low or 'persist-root' in low or 'keyring' in low
                  or 'mmc-data' in low):
                guess = 'metamask'
            elif ('okx' in low or 'okex' in low) and low.endswith('wallet'):
                guess = 'okx'
            elif 'trust.json' in low or 'trustwallet' in low or 'com.sixdays.trust' in low:
                guess = 'trust-wallet'
            elif 'bitpie' in low:
                guess = 'bitpie'
            elif 'tonkeeper' in low or 'jbig' in low:
                guess = 'tonkeeper'
            elif 'utc--' in low:
                guess = 'web3-keystore'
            elif 'coin98' in low:
                guess = 'coin98'
            else:
                # 2) 内容特征（前 4KB）
                try:
                    with open(path, 'rb') as f:
                        head = f.read(4096).decode('utf-8', 'ignore').lower()
                    if ('wallet_secure_backup' in head or 'rn-secure-storage' in head
                            or 'coin98' in head):
                        guess = 'coin98'
                    elif ('trustwallet' in head or 'activeaccounts' in head
                            or 'com.sixdays.trust' in head):
                        guess = 'trust-wallet'
                    elif ('com.bitpie.wallet' in head or 'seedphraseentropy' in head):
                        guess = 'bitpie'
                    elif ('com.jbig.tonkeeper' in head or 'mnemonics_vault' in head
                            or 'encrypted-scrypt-tweetnacl' in head):
                        guess = 'tonkeeper'
                    elif ('smartwallet' in head or ('mnemonic' in head and 'encrypted' in head)
                            or 'expo-secure-store' in head):
                        guess = 'uniswap-mobile'
                    elif 'keyringcontroller' in head or '"vault"' in head or 'lib":"' in head:
                        guess = 'metamask'
                    elif 'ciphertext' in head and 'kdfparams' in head:
                        guess = 'web3-keystore'
                except OSError:
                    pass
    return total, files, guess


def detect_wallet_from_path(path):
    """读取并识别单个钱包文件，返回钱包 dict（识别交由 qb 插件完成）。"""
    return qb.detect_path(path)


def wallet_display_name(wallet):
    return qb.display_name(wallet)


def recover_one_wallet(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    """按钱包类型分发给 qb 对应插件执行恢复。"""
    return qb.recover_one(wallet, stream_factory, workers, batch_size, skip, limit,
                          progress, on_progress)


# ---------------------------------------------------------------------------
# 6) 自检
# ---------------------------------------------------------------------------
def selftest():
    # BIP39 / NaCl 等原语现由 qb 插件包提供，自检直接校验这些实现
    from qb.bitpie_wallet import entropy_to_mnemonic, mnemonic_to_seed
    from qb.tonkeeper_wallet import hsalsa20, poly1305, secretbox_open, secretbox_seal

    ok = True

    def check(name, got, want):
        nonlocal ok
        good = (got == want)
        ok = ok and good
        print(f"  [{'PASS' if good else 'FAIL'}] {name}")

    print("自检开始（校验本脚本算法实现）...")

    check("keccak256('')",
          keccak256(b"").hex(),
          "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470")
    check("keccak256('abc')",
          keccak256(b"abc").hex(),
          "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45")

    key = bytes.fromhex("000102030405060708090a0b0c0d0e0f")
    pt = bytes.fromhex("00112233445566778899aabbccddeeff")
    ct = aes128_encrypt_block(pt, key)
    check("AES-128 encrypt (FIPS-197 C.1)",
          ct.hex(),
          "69c4e0d86a7b0430d8cdb78070b4c55a")
    iv0 = bytes.fromhex("00000000000000000000000000000000")
    # CTR 往返：先用 CTR 加密再解密（CTR 加解密同一运算）
    ctr_ct = aes128_ctr_decrypt(pt, key, iv0)
    check("AES-128-CTR 往返解密",
          aes128_ctr_decrypt(ctr_ct, key, iv0).hex(),
          pt.hex())

    key256 = bytes.fromhex("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f")
    ct256 = aes256_encrypt_block(pt, key256)
    check("AES-256 encrypt (FIPS-197 C.3)",
          ct256.hex(),
          "8ea2b7ca516745bfeafc49904b496089")
    check("AES-256 decrypt (FIPS-197 C.3)",
          aes256_decrypt_block(ct256, key256).hex(),
          pt.hex())
    # CBC 往返（含 PKCS7 填充）
    sample = b'{"type":"HD Key Tree","mnemonic":"defy annual market lounge"}'
    pad = 16 - (len(sample) % 16)
    sample_padded = sample + bytes([pad]) * pad
    iv256 = bytes.fromhex("0102030405060708090a0b0c0d0e0f10")
    cbc_ct = bytearray()
    prev = iv256
    for i in range(0, len(sample_padded), 16):
        blk = bytes(b ^ p for b, p in zip(sample_padded[i:i + 16], prev))
        prev = aes256_encrypt_block(blk, key256)
        cbc_ct.extend(prev)
    check("AES-256-CBC 往返解密",
          aes256_cbc_decrypt(bytes(cbc_ct), key256, iv256).hex(),
          sample.hex())

    check("PBKDF2-HMAC-SHA256('password','salt',1)",
          hashlib.pbkdf2_hmac('sha256', b'password', b'salt', 1, 32).hex(),
          "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b")

    # BIP39 官方测试向量（熵全 0，passphrase=TREZOR）
    check("BIP39 熵->助记词 (全 0)",
          entropy_to_mnemonic(bytes(16)),
          "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about")
    check("BIP39 助记词->种子 (TREZOR)",
          mnemonic_to_seed(
              "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
              "TREZOR").hex(),
          "c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04")

    # NaCl 官方 crypto_core_hsalsa20 向量（Tonkeeper secretbox 依赖）
    check("HSalsa20 core1 (NaCl)",
          hsalsa20(
              bytes.fromhex("69696ee955b62b73cd62bda875fc73d6"),
              bytes.fromhex("1b27556473e985d462cd51197a9a46c76009549eac6474f206c4ee0844f68389")).hex(),
          "dc908dda0b9344a953629b733820778880f3ceb421bb61b91cbd4c3e66256ce4")
    check("Poly1305 (RFC 8439 2.5.2)",
          poly1305(b"Cryptographic Forum Research Group",
                   bytes.fromhex("85d6be7857556d337f4452fe42d506a80103808afb0db2fd4abff6af4149f51b")).hex(),
          "a8061dc1305136c6c22b8baf0c0127a9")
    _sb_key = bytes(range(32))
    _sb_nonce = bytes(range(24))
    _sb_msg = b"hello tonkeeper secretbox"
    check("secretbox 往返",
          secretbox_open(secretbox_seal(_sb_msg, _sb_nonce, _sb_key), _sb_nonce, _sb_key),
          _sb_msg)

    print("自检完成：" + ("全部通过" if ok else "存在失败，请勿继续使用"))
    return 0 if ok else 1


# ---------------------------------------------------------------------------
# 7) API Key
# ---------------------------------------------------------------------------
def generate_api_key(save_path=None):
    key = secrets.token_urlsafe(32)
    path = save_path or _DEFAULT_API_KEY_FILE
    with open(path, 'w', encoding='utf-8') as f:
        f.write(key + "\n")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return key, path


def load_api_key(explicit=None, key_file=None):
    if explicit:
        return explicit.strip()
    path = key_file or _DEFAULT_API_KEY_FILE
    env = os.environ.get("RECOVER_API_KEY", "").strip()
    if env:
        return env
    if os.path.isfile(path):
        with open(path, 'r', encoding='utf-8') as f:
            return f.read().strip()
    return None


def _constant_time_eq(a, b):
    if a is None or b is None:
        return False
    aa, bb = a.encode('utf-8'), b.encode('utf-8')
    if len(aa) != len(bb):
        # 仍做一次 compare，避免长度侧信道过于明显
        secrets.compare_digest(aa, aa)
        return False
    return secrets.compare_digest(aa, bb)


# ---------------------------------------------------------------------------
# 8) HTTP API：外部传 key + zip；异步任务返回状态/密码
# ---------------------------------------------------------------------------
# status: pending | running | completed | failed
_STATUS_LABEL = {
    "pending": "等待中",
    "running": "正在进行",
    "completed": "已完成",
    "failed": "失败",
}


_ACTIVE_STATUSES = ("pending", "running")


def _mask_key(key):
    """API Key 脱敏显示：保留首尾，中间打码。"""
    if not key:
        return ""
    if len(key) <= 10:
        return key[:2] + "****" + key[-2:]
    return key[:4] + "••••••••" + key[-4:]


def _clamp_concurrency(workers, max_jobs, cpu=None):
    """保证 workers * max_jobs <= CPU 核数；超出则优先调小 workers。

    返回 (workers, max_jobs, clamped)，clamped 表示是否被自动调整过。
    """
    cpu = cpu or _cpu_count()
    workers = max(1, int(workers or 1))
    max_jobs = max(1, int(max_jobs or 1))
    max_jobs = min(max_jobs, cpu)  # 并发任务数本身也不能超过核数
    clamped = False
    if workers * max_jobs > cpu:
        workers = max(1, cpu // max_jobs)
        clamped = True
    return workers, max_jobs, clamped


# ---------------------------------------------------------------------------
# 管理后台（单页仪表盘）：查看运行情况、成功率、已生成的 API Key、任务列表
# ---------------------------------------------------------------------------
_DASHBOARD_HTML = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>recover_wallet 管理后台</title>
<style>
:root{--bg:#0e1016;--panel:#161a22;--panel2:#1c212b;--line:#2a303c;--txt:#e7eaf0;--mut:#8a93a6;--acc:#4f8cff;--ok:#2fbf71;--warn:#f0a92b;--err:#ef5350;}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--txt);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
header{display:flex;align-items:center;gap:14px;padding:14px 22px;border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:10}
.brand{font-size:16px;font-weight:600;letter-spacing:.2px}
.brand small{color:var(--mut);font-weight:400;margin-left:6px}
.spacer{flex:1}
.badge{padding:4px 12px;border-radius:999px;font-size:13px;font-weight:600;border:1px solid transparent}
.badge.busy{background:rgba(240,169,43,.15);color:var(--warn);border-color:rgba(240,169,43,.35)}
.badge.idle{background:rgba(47,191,113,.13);color:var(--ok);border-color:rgba(47,191,113,.35)}
.muted{color:var(--mut);font-size:12.5px}
.keybar{display:none;gap:10px;align-items:center;padding:12px 22px;background:#3a2a12;border-bottom:1px solid #5a4318;color:#ffd9a0}
.keybar.show{display:flex}
.keybar input{flex:0 0 360px;padding:7px 10px;border-radius:7px;border:1px solid #6b5220;background:#241a08;color:#ffe8c2;font-family:ui-monospace,Consolas,monospace}
main{padding:20px 22px;max-width:1280px;margin:0 auto}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-bottom:18px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.card .k{color:var(--mut);font-size:12.5px;margin-bottom:8px}
.card .v{font-size:24px;font-weight:700;line-height:1.2}
.card .v.small{font-size:17px}
.card .s{color:var(--mut);font-size:12px;margin-top:6px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;margin-bottom:18px;overflow:hidden}
.ph{display:flex;align-items:center;gap:10px;padding:13px 16px;border-bottom:1px solid var(--line)}
.ph h3{margin:0;font-size:14.5px;font-weight:600}
.keyrow{display:flex;gap:10px;align-items:center;padding:14px 16px}
.keyrow input{flex:1;padding:9px 12px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);color:var(--txt);font-family:ui-monospace,Consolas,monospace;font-size:13.5px}
button{cursor:pointer;border:1px solid var(--line);background:var(--panel2);color:var(--txt);padding:8px 14px;border-radius:8px;font-size:13px}
button:hover{border-color:var(--acc);color:#fff}
button.primary{background:var(--acc);border-color:var(--acc);color:#fff}
.tblwrap{overflow:auto;max-height:460px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:9px 14px;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}
th{color:var(--mut);font-weight:600;font-size:12px;position:sticky;top:0;background:var(--panel)}
tbody tr:hover{background:var(--panel2)}
.mono{font-family:ui-monospace,Consolas,monospace;font-size:12.5px}
.pill{padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600}
.pill.running{background:rgba(79,140,255,.16);color:#8fb8ff}
.pill.pending{background:rgba(138,147,166,.18);color:#b9c1d1}
.pill.completed{background:rgba(47,191,113,.15);color:#63d99a}
.pill.failed{background:rgba(239,83,80,.16);color:#ff9b98}
.ok{color:var(--ok)}.err{color:var(--err)}.warn{color:var(--warn)}
.fchips{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}
.fchip{padding:2px 8px;border-radius:6px;font-size:11.5px;font-weight:600;white-space:nowrap}
.fchip.found{background:rgba(47,191,113,.15);color:#63d99a}
.fchip.partial{background:rgba(240,169,43,.15);color:#f0a92b}
.fchip.failed{background:rgba(239,83,80,.16);color:#ff9b98}
.wlist{display:flex;flex-direction:column;gap:4px;margin-top:4px;max-width:420px}
.wrow{font-size:12px;line-height:1.35;white-space:normal;word-break:break-all}
.wrow .wn{color:var(--txt);font-weight:600}
.wrow .wp{font-family:ui-monospace,Consolas,monospace}
.fchip.not_found{background:rgba(239,83,80,.14);color:#ff9b98}
.fchip.no_wallet{background:rgba(138,147,166,.18);color:#b9c1d1}
.empty{padding:22px 16px;color:var(--mut);text-align:center}
#toast{position:fixed;right:22px;bottom:22px;background:var(--panel2);border:1px solid var(--acc);color:#fff;padding:10px 16px;border-radius:9px;opacity:0;transition:.25s;pointer-events:none}
#toast.show{opacity:1}
.form{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;padding:14px 16px}
.field{display:flex;flex-direction:column;gap:6px}
.field label{color:var(--mut);font-size:12.5px}
.field input,.field select{padding:8px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);color:var(--txt);font-size:13.5px}
.field input[type=checkbox]{width:18px;height:18px;align-self:flex-start}
.field .hint{color:var(--mut);font-size:11.5px}
.formactions{display:flex;align-items:center;gap:12px;padding:0 16px 16px;flex-wrap:wrap}
</style>
</head>
<body>
<header>
  <div class="brand">🔐 recover_wallet <small>管理后台</small></div>
  <div class="spacer"></div>
  <div id="stateBadge" class="badge idle">连接中…</div>
  <div class="muted" id="clock">--</div>
</header>

<div id="keybar" class="keybar">
  <span>需要 API Key：</span>
  <input id="keyInput" type="password" placeholder="粘贴服务端 API Key"/>
  <button class="primary" onclick="saveKey()">连接</button>
  <span id="keyMsg"></span>
</div>

<main>
  <section class="cards">
    <div class="card"><div class="k">服务状态</div><div class="v small" id="cState">--</div><div class="s" id="cUptime">--</div></div>
    <div class="card"><div class="k">成功率</div><div class="v" id="cRate">--</div><div class="s" id="cRateSub">--</div></div>
    <div class="card"><div class="k">累计爆破次数</div><div class="v" id="cTried">--</div><div class="s" id="cTriedSub">--</div></div>
    <div class="card"><div class="k">当前速度</div><div class="v" id="cSpeed">--</div><div class="s" id="cSpeedSub">--</div></div>
    <div class="card"><div class="k">任务统计</div><div class="v" id="cJobs">--</div><div class="s" id="cJobsSub">--</div></div>
    <div class="card"><div class="k">算力配置</div><div class="v small" id="cCpu">--</div><div class="s" id="cCpuSub">--</div></div>
  </section>

  <section class="panel">
    <div class="ph"><h3>服务端 API Key</h3><span class="muted">外部调用鉴权：Header <span class="mono">X-API-Key</span></span></div>
    <div class="keyrow">
      <input id="apiKeyShow" type="text" readonly value="--"/>
      <button id="keyToggle" onclick="toggleKey()">显示</button>
      <button onclick="copyKey()">复制</button>
    </div>
  </section>

  <section class="panel">
    <div class="ph"><h3>爆破设置</h3><span class="muted">进程数 × 并发任务 建议不超过 CPU 核数，超出将自动调小进程数</span></div>
    <div class="form">
      <div class="field">
        <label>每任务进程数 (workers)</label>
        <input id="setWorkers" type="number" min="1" step="1" oninput="updateHint()"/>
        <span class="hint">单个任务的爆破进程数</span>
      </div>
      <div class="field">
        <label>最大并发任务数 (max_concurrent_jobs)</label>
        <input id="setMaxJobs" type="number" min="1" step="1" oninput="updateHint()"/>
        <span class="hint">同时运行的任务数，超出排队</span>
      </div>
      <div class="field">
        <label>选择字典文件</label>
        <select id="setDict" onchange="onDictSel()"></select>
        <span class="hint" id="dictHint">--</span>
      </div>
      <div class="field">
        <label>服务端字典路径</label>
        <input id="setDictPath" type="text" placeholder="留空则使用 zip 内字典"/>
        <span class="hint">可手填绝对路径，保存时校验文件是否存在</span>
      </div>
      <div class="field">
        <label>优先使用服务端字典</label>
        <input id="setPrefer" type="checkbox"/>
        <span class="hint">请求未指定字典时，改用上面的服务端字典</span>
      </div>
    </div>
    <div class="formactions">
      <button class="primary" onclick="saveSettings()">保存设置</button>
      <span id="setHint" class="muted">--</span>
    </div>
  </section>

  <section class="panel">
    <div class="ph"><h3>进行中任务</h3><span class="muted" id="activeCount">0 个</span></div>
    <div class="tblwrap">
      <table>
        <thead><tr><th>任务 ID</th><th>状态</th><th>钱包</th><th>已尝试</th><th>速度</th><th>运行时长</th><th>消息</th></tr></thead>
        <tbody id="activeBody"></tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <div class="ph"><h3>全部任务</h3><span class="muted" id="allCount">0 个</span></div>
    <div class="tblwrap">
      <table>
        <thead><tr><th>任务 ID</th><th>状态</th><th>钱包</th><th>结果</th><th>已尝试</th><th>用时</th><th>创建时间</th></tr></thead>
        <tbody id="allBody"></tbody>
      </table>
    </div>
  </section>
</main>

<div id="toast"></div>

<script>
const LS_KEY = 'recover_admin_key';
let rawKey = '', keyVisible = false, timer = null;

function getKey(){ return localStorage.getItem(LS_KEY) || ''; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function mask(k){ if(!k) return '--'; if(k.length<=10) return k.slice(0,2)+'****'+k.slice(-2); return k.slice(0,4)+'••••••••'+k.slice(-4); }
function fmtTime(ts){ return ts ? new Date(ts*1000).toLocaleString() : '--'; }
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),1500); }

async function api(path){
  const r = await fetch(path, { headers: { 'X-API-Key': getKey() } });
  let data = {}; try { data = await r.json(); } catch(e){}
  return { status: r.status, data: data };
}

function saveKey(){
  const v = document.getElementById('keyInput').value.trim();
  if(!v){ document.getElementById('keyMsg').textContent='请输入 API Key'; return; }
  localStorage.setItem(LS_KEY, v);
  document.getElementById('keyMsg').textContent='';
  refresh();
}

function toggleKey(){
  keyVisible = !keyVisible;
  document.getElementById('apiKeyShow').value = keyVisible ? rawKey : mask(rawKey);
  document.getElementById('keyToggle').textContent = keyVisible ? '隐藏' : '显示';
}

function copyKey(){
  if(!rawKey){ toast('暂无 API Key'); return; }
  navigator.clipboard.writeText(rawKey).then(()=>toast('已复制 API Key')).catch(()=>toast('复制失败，请手动选择'));
}

function showKeyBar(show, msg){
  document.getElementById('keybar').classList.toggle('show', show);
  if(msg) document.getElementById('keyMsg').textContent = msg;
}

function folderText(j){
  if(!j.folders || !j.folders.length) return '';
  const tot = j.folders.reduce((a,f) => a + (f.total||0), 0);
  const hit = j.folders.reduce((a,f) => a + (f.found||0), 0);
  const chips = j.folders.map(f => {
    const st = f.status || (f.found ? 'found' : (f.total ? 'not_found' : 'no_wallet'));
    const mark = st === 'found' ? '✓' : (st === 'partial' ? '◐' : (st === 'not_found' || st === 'failed' ? '✗' : '—'));
    const label = f.wallet || f.folder || '';
    const tip = (f.status_text||'') + ' · ' + (f.found||0) + '/' + (f.total||0);
    return '<span class="fchip ' + esc(st) + '" title="' + esc(tip) + '">'
         + mark + ' ' + esc(label) + '</span>';
  }).join('');
  return ' <span class="muted">[' + j.folders.length + ' 文件夹 · ' + hit + '/' + tot + ']</span>'
       + '<div class="fchips">' + chips + '</div>';
}

function walletListText(j){
  const list = (j.wallets && j.wallets.length) ? j.wallets
             : (j.results && j.results.length) ? j.results : [];
  if(!list.length){
    if(j.wallet_name) return '<span class="muted">' + esc(j.wallet_name) + '</span>' + folderText(j);
    return '<span class="muted">--</span>' + folderText(j);
  }
  const rows = list.map(r => {
    const name = r.wallet_name || r.wallet_type || r.folder || r.keystore || '?';
    const ok = !!r.found;
    const st = r.status_text || (ok ? '已恢复' : '未命中');
    return '<div class="wrow">'
         + '<span class="wn">' + esc(name) + '</span> '
         + '<span class="' + (ok ? 'ok' : 'err') + '">' + esc(st) + '</span>'
         + '</div>';
  }).join('');
  const summary = (j.found_count != null && j.total_count != null)
    ? '<span class="muted">[' + j.found_count + '/' + j.total_count + ']</span>' : '';
  return summary + '<div class="wlist">' + rows + '</div>' + folderText(j);
}

function renderActive(active){
  const body = document.getElementById('activeBody');
  if(!active.length){ body.innerHTML = '<tr><td colspan="7" class="empty">暂无进行中任务</td></tr>'; return; }
  body.innerHTML = active.map(j => '<tr>'
    + '<td class="mono">' + esc((j.job_id||'').slice(0,8)) + '</td>'
    + '<td><span class="pill ' + esc(j.status) + '">' + esc(j.status_text) + '</span></td>'
    + '<td>' + walletListText(j) + '</td>'
    + '<td class="mono">' + (j.tried||0) + '</td>'
    + '<td class="mono">' + (j.rate||0) + '/s</td>'
    + '<td class="mono">' + esc(j.running_for_text||'--') + '</td>'
    + '<td class="muted">' + esc(j.message||'') + '</td>'
    + '</tr>').join('');
}

function resultText(j){
  if(j.status === 'failed') return '<span class="err">' + esc(j.error||'失败') + '</span>';
  const list = (j.wallets && j.wallets.length) ? j.wallets
             : (j.results && j.results.length) ? j.results : [];
  if(list.length){
    return '<div class="wlist">' + list.map(r => {
      const name = r.wallet_name || r.wallet_type || r.folder || '?';
      if(r.found){
        let val = r.password;
        if(!val && r.mnemonic) val = '助记词: ' + r.mnemonic;
        if(!val && r.private_key) val = '私钥: ' + r.private_key;
        if(!val) val = '已找回';
        return '<div class="wrow"><span class="wn">' + esc(name) + '</span> '
             + '<span class="ok wp">' + esc(val) + '</span></div>';
      }
      const why = r.error || r.status_text || '未命中';
      return '<div class="wrow"><span class="wn">' + esc(name) + '</span> '
           + '<span class="err">' + esc(why) + '</span></div>';
    }).join('') + '</div>';
  }
  if(j.found){
    if(j.password) return '<span class="ok mono">' + esc(j.password) + '</span>';
    return '<span class="ok">已找回</span>';
  }
  if(j.status === 'completed') return '<span class="muted">未命中</span>';
  return '<span class="muted">--</span>';
}

function renderAll(jobs){
  const body = document.getElementById('allBody');
  if(!jobs.length){ body.innerHTML = '<tr><td colspan="7" class="empty">暂无任务</td></tr>'; return; }
  body.innerHTML = jobs.map(j => '<tr>'
    + '<td class="mono">' + esc((j.job_id||'').slice(0,8)) + '</td>'
    + '<td><span class="pill ' + esc(j.status) + '">' + esc(j.status_text) + '</span></td>'
    + '<td>' + walletListText(j) + '</td>'
    + '<td>' + resultText(j) + '</td>'
    + '<td class="mono">' + (j.tried||0) + '</td>'
    + '<td class="mono">' + esc(j.running_for_text||'--') + '</td>'
    + '<td class="muted">' + fmtTime(j.created_at) + '</td>'
    + '</tr>').join('');
}

async function postJson(path, obj){
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': getKey() },
    body: JSON.stringify(obj)
  });
  let data = {}; try { data = await r.json(); } catch(e){}
  return { status: r.status, data: data };
}

let settingsLoaded = false, cpuCount = 0;

function updateHint(){
  const w = parseInt(document.getElementById('setWorkers').value || '0', 10) || 0;
  const m = parseInt(document.getElementById('setMaxJobs').value || '0', 10) || 0;
  const prod = w * m;
  const el = document.getElementById('setHint');
  let txt = w + ' × ' + m + ' = ' + prod + (cpuCount ? '（CPU ' + cpuCount + ' 核）' : '');
  if(cpuCount && prod > cpuCount) txt += '，超出将自动调小进程数';
  el.textContent = txt;
  el.className = (cpuCount && prod > cpuCount) ? 'warn' : 'muted';
}

function onDictSel(){
  const v = document.getElementById('setDict').value;
  if(v) document.getElementById('setDictPath').value = v;
}

async function loadSettings(){
  const r = await api('/settings');
  if(r.status !== 200) return;
  const s = r.data;
  cpuCount = s.cpu_count || 0;
  document.getElementById('setWorkers').value = s.workers || 1;
  document.getElementById('setMaxJobs').value = s.max_concurrent_jobs || 1;
  document.getElementById('setPrefer').checked = !!s.prefer_server_dict;
  document.getElementById('setDictPath').value = s.server_dict || '';
  const sel = document.getElementById('setDict');
  const files = s.dict_files || [];
  sel.innerHTML = '<option value="">（不使用服务端字典）</option>' + files.map(f =>
    '<option value="' + esc(f.path) + '">' + esc(f.name) + '（' + Math.round((f.size||0)/1024) + ' KB）</option>').join('');
  sel.value = s.server_dict || '';
  document.getElementById('dictHint').textContent = s.server_dict
    ? (s.server_dict_exists ? '已加载 ' + Math.round((s.server_dict_size||0)/1024) + ' KB' : '文件不存在')
    : '未配置，将使用 zip 内字典';
  updateHint();
  settingsLoaded = true;
}

async function saveSettings(){
  const payload = {
    workers: document.getElementById('setWorkers').value,
    max_concurrent_jobs: document.getElementById('setMaxJobs').value,
    server_dict: document.getElementById('setDictPath').value.trim(),
    prefer_server_dict: document.getElementById('setPrefer').checked
  };
  const r = await postJson('/settings', payload);
  if(r.status === 200 && r.data.ok){
    toast(r.data.note || '设置已保存');
    await loadSettings();
  } else {
    toast('保存失败：' + ((r.data && r.data.error) || ('HTTP ' + r.status)));
  }
}

async function refresh(){
  const s = await api('/status');
  if(s.status === 401){
    showKeyBar(true, getKey() ? 'API Key 无效，请重新输入' : '请输入服务端 API Key 以查看数据');
    document.getElementById('stateBadge').textContent = '未授权';
    document.getElementById('stateBadge').className = 'badge busy';
    return;
  }
  if(s.status !== 200){ showKeyBar(true, '无法连接服务端 (HTTP ' + s.status + ')'); return; }
  showKeyBar(false);
  const st = s.data;

  const badge = document.getElementById('stateBadge');
  badge.textContent = st.state_text || '--';
  badge.className = 'badge ' + (st.busy ? 'busy' : 'idle');

  document.getElementById('cState').textContent = st.state_text || '--';
  document.getElementById('cUptime').textContent = '已运行 ' + (st.uptime_text||'--');
  document.getElementById('cRate').textContent = st.success_rate_text || '0.00%';
  document.getElementById('cRateSub').textContent = '成功 ' + (st.success_count||0) + ' / 已结束 ' + (st.finished_count||0);
  document.getElementById('cTried').textContent = (st.try_count||0).toLocaleString();
  document.getElementById('cTriedSub').textContent = '进行中 ' + (st.try_count_active||0).toLocaleString();
  document.getElementById('cSpeed').textContent = (st.current_rate||0) + '/s';
  document.getElementById('cSpeedSub').textContent = st.busy ? '空闲 ' + (st.idle_text||'0秒') : '已空闲 ' + (st.idle_text||'0秒');
  const c = st.counts || {};
  document.getElementById('cJobs').textContent = (c.total||0);
  document.getElementById('cJobsSub').textContent = '进行 ' + (c.active||0) + ' · 排队 ' + (c.pending||0) + ' · 失败 ' + (c.failed||0);
  document.getElementById('cCpu').textContent = (st.cpu_count||'--') + ' 核';
  document.getElementById('cCpuSub').textContent = '默认进程 ' + (st.default_workers||'--') + ' · 最大并发任务 ' + (st.max_concurrent_jobs||'--');

  document.getElementById('activeCount').textContent = (st.active_jobs||[]).length + ' 个';
  renderActive(st.active_jobs || []);

  const jr = await api('/jobs');
  if(jr.status === 200){
    const jobs = jr.data.jobs || [];
    document.getElementById('allCount').textContent = jobs.length + ' 个';
    renderAll(jobs);
  }

  const kr = await api('/apikey');
  if(kr.status === 200){
    rawKey = kr.data.api_key || '';
    document.getElementById('apiKeyShow').value = keyVisible ? rawKey : mask(rawKey);
  }

  if(!settingsLoaded) loadSettings();

  document.getElementById('clock').textContent = '更新于 ' + new Date().toLocaleTimeString();
}

function boot(){
  document.getElementById('keyInput').value = getKey();
  refresh();
  timer = setInterval(refresh, 3000);
}
boot();
</script>
</body>
</html>
"""


class _ApiState:
    api_key = None
    default_workers = _cpu_count()
    max_concurrent_jobs = 1
    server_dict = None
    prefer_server_dict = True
    jobs = None
    lock = None
    started_at = 0.0
    last_activity_at = 0.0
    last_job_finished_at = None
    executor = None
    job_futures = None

    def __init__(self):
        now = time.time()
        self.jobs = {}
        self.lock = threading.Lock()
        self.started_at = now
        self.last_activity_at = now
        self.last_job_finished_at = None
        self.executor = None
        self.job_futures = {}
        self.server_dict = None
        self.prefer_server_dict = True

    def touch(self, when=None):
        self.last_activity_at = when if when is not None else time.time()


def _truthy(v):
    if isinstance(v, bool):
        return v
    if v is None:
        return False
    return str(v).strip().lower() in ("1", "true", "yes", "on", "y")


def _truthy_default(v, default):
    """字段未提供时取默认值，提供时按 _truthy 解析。"""
    if v is None or (isinstance(v, str) and v.strip() == ""):
        return default
    return _truthy(v)


def _fmt_duration(seconds):
    """秒数 -> 可读时长。"""
    seconds = max(0, int(seconds or 0))
    h, rem = divmod(seconds, 3600)
    m, s = divmod(rem, 60)
    if h:
        return "%d小时%d分%d秒" % (h, m, s)
    if m:
        return "%d分%d秒" % (m, s)
    return "%d秒" % s


def _job_public(job, include_ok=False):
    """对外返回的任务视图（含中文状态、各钱包成功/失败明细）。"""
    status = job.get("status", "pending")
    now = time.time()
    created = job.get("created_at") or now
    started = job.get("started_at")
    finished = job.get("finished_at")
    if status in _ACTIVE_STATUSES:
        running_for = now - (started or created)
    else:
        running_for = (finished or now) - (started or created)
    results = job.get("results") or []
    wallets = job.get("wallets")
    if wallets is None:
        wallets = [_result_brief(r) for r in results]
    out = {
        "job_id": job["id"],
        "status": status,
        "status_text": _STATUS_LABEL.get(status, status),
        "message": job.get("message", ""),
        "created_at": created,
        "started_at": started,
        "finished_at": finished,
        "running_for": round(running_for, 2),
        "running_for_text": _fmt_duration(running_for),
        "tried": job.get("tried", 0),
        "rate": job.get("rate", 0),
        "elapsed": job.get("elapsed", 0),
        "found": job.get("found", False),
        "found_count": job.get("found_count", sum(1 for r in results if r.get("found"))),
        "total_count": job.get("total_count", len(results)),
        "password": job.get("password"),
        "wallet_name": job.get("wallet_name") or _summarize_wallet_names(results),
        "keystore": job.get("keystore"),
        "plaintext_utf8": job.get("plaintext_utf8"),
        "plaintext_hex": job.get("plaintext_hex"),
        # results：完整明细；wallets：成功/失败都带的简要列表（便于区分是哪个钱包）
        "results": results,
        "wallets": wallets,
        "folders": job.get("folders"),
        "error": job.get("error"),
    }
    if include_ok:
        out["ok"] = True
    return out


def _collect_overview(state):
    """服务总览：忙碌/空闲、未结束任务、空闲时长、爆破数量、成功率等。"""
    now = time.time()
    with state.lock:
        all_jobs = list(state.jobs.values())
        started_at = state.started_at
        last_activity_at = state.last_activity_at
        last_job_finished_at = state.last_job_finished_at

    active = [j for j in all_jobs if j.get("status") in _ACTIVE_STATUSES]
    pending = [j for j in active if j.get("status") == "pending"]
    running = [j for j in active if j.get("status") == "running"]
    completed = [j for j in all_jobs if j.get("status") == "completed"]
    failed = [j for j in all_jobs if j.get("status") == "failed"]
    found = [j for j in completed if j.get("found")]
    finished = completed + failed  # 已结束任务（含失败）

    # 爆破数量：各任务已尝试密码次数之和
    try_count_total = sum(int(j.get("tried") or 0) for j in all_jobs)
    try_count_active = sum(int(j.get("tried") or 0) for j in active)
    try_count_done = sum(int(j.get("tried") or 0) for j in finished)
    current_rate = sum(float(j.get("rate") or 0) for j in running)

    success_count = len(found)
    finished_count = len(finished)
    # 成功率 = 找回密码任务数 / 已结束任务数
    if finished_count > 0:
        success_rate = success_count * 100.0 / finished_count
    else:
        success_rate = 0.0
    success_rate_text = "%.2f%%" % success_rate

    busy = len(active) > 0
    if busy:
        idle_seconds = 0.0
        oldest = min(
            (j.get("started_at") or j.get("created_at") or now for j in active),
            default=now,
        )
        busy_seconds = now - oldest
        state_text = "忙碌"
    else:
        anchor = last_job_finished_at or last_activity_at or started_at
        idle_seconds = now - anchor
        busy_seconds = 0.0
        state_text = "空闲"

    uptime = now - started_at
    if busy:
        message = "当前有 %d 个未结束任务，已爆破 %d 次" % (len(active), try_count_total)
    else:
        message = "空闲中，已空闲 %s；累计爆破 %d 次，成功率 %s" % (
            _fmt_duration(idle_seconds), try_count_total, success_rate_text
        )

    return {
        "ok": True,
        "service": "recover_wallet",
        "state": "busy" if busy else "idle",
        "state_text": state_text,
        "busy": busy,
        "idle": not busy,
        "idle_seconds": round(idle_seconds, 2),
        "idle_text": _fmt_duration(idle_seconds),
        "busy_seconds": round(busy_seconds, 2),
        "busy_text": _fmt_duration(busy_seconds),
        "uptime_seconds": round(uptime, 2),
        "uptime_text": _fmt_duration(uptime),
        "started_at": started_at,
        "last_activity_at": last_activity_at,
        "last_job_finished_at": last_job_finished_at,
        "cpu_count": _cpu_count(),
        "default_workers": state.default_workers,
        "max_concurrent_jobs": state.max_concurrent_jobs,
        # 爆破 / 成功率
        "try_count": try_count_total,
        "crack_count": try_count_total,          # 别名：爆破数量
        "try_count_active": try_count_active,    # 进行中任务已尝试
        "try_count_done": try_count_done,        # 已结束任务尝试总和
        "current_rate": round(current_rate, 2),  # 当前速度（次/秒）
        "success_count": success_count,          # 成功找回密码的任务数
        "finished_count": finished_count,        # 已结束任务数
        "success_rate": round(success_rate, 4),  # 百分比数值，如 50.0
        "success_rate_text": success_rate_text,  # "50.00%"
        "counts": {
            "active": len(active),
            "pending": len(pending),
            "queued": len(pending),
            "running": len(running),
            "completed": len(completed),
            "failed": len(failed),
            "found": success_count,
            "finished": finished_count,
            "total": len(all_jobs),
            "try_count": try_count_total,
            "success_count": success_count,
        },
        "stats": {
            "crack_count": try_count_total,
            "try_count": try_count_total,
            "try_count_active": try_count_active,
            "success_count": success_count,
            "finished_count": finished_count,
            "success_rate": round(success_rate, 4),
            "success_rate_text": success_rate_text,
            "current_rate": round(current_rate, 2),
        },
        "active_jobs": [_job_public(j) for j in sorted(
            active, key=lambda x: x.get("created_at") or 0, reverse=True
        )],
        "message": message,
    }


def _list_dict_files(limit=200):
    """列出脚本目录下可用字典文件（.txt），供管理后台选择。"""
    out = []
    try:
        for fn in sorted(os.listdir(_SCRIPT_DIR)):
            p = os.path.join(_SCRIPT_DIR, fn)
            if os.path.isfile(p) and fn.lower().endswith(".txt"):
                out.append({"name": fn, "path": p, "size": os.path.getsize(p)})
    except OSError:
        pass
    return out[:limit]


def _dict_info(path):
    if not path:
        return {"path": None, "exists": False, "size": 0}
    ok = os.path.isfile(path)
    return {"path": path, "exists": ok, "size": os.path.getsize(path) if ok else 0}


def _settings_public(state):
    """对外返回当前爆破设置（并发、字典等）。"""
    cpu = _cpu_count()
    info = _dict_info(state.server_dict)
    return {
        "ok": True,
        "cpu_count": cpu,
        "workers": state.default_workers,
        "max_concurrent_jobs": state.max_concurrent_jobs,
        "product": state.default_workers * state.max_concurrent_jobs,
        "server_dict": state.server_dict or "",
        "server_dict_exists": info["exists"],
        "server_dict_size": info["size"],
        "prefer_server_dict": state.prefer_server_dict,
        "dict_files": _list_dict_files(),
        "dict_default": _DEFAULT_DICT,
    }


def _resize_executor(state):
    """按新的并发上限重建线程池（旧池不再接收新任务）。"""
    old = state.executor
    state.executor = ThreadPoolExecutor(
        max_workers=state.max_concurrent_jobs,
        thread_name_prefix="recover-job",
    )
    if old is not None:
        old.shutdown(wait=False)


def _update_settings(state, data):
    """应用管理后台提交的设置，返回对外设置视图（含 note）。"""
    cpu = _cpu_count()
    workers = state.default_workers
    max_jobs = state.max_concurrent_jobs
    server_dict = state.server_dict
    prefer = state.prefer_server_dict

    if "workers" in data and str(data.get("workers") or "").strip() != "":
        try:
            workers = int(data["workers"])
        except (TypeError, ValueError):
            return {"ok": False, "error": "workers 必须是整数"}
    if "max_concurrent_jobs" in data and str(data.get("max_concurrent_jobs") or "").strip() != "":
        try:
            max_jobs = int(data["max_concurrent_jobs"])
        except (TypeError, ValueError):
            return {"ok": False, "error": "max_concurrent_jobs 必须是整数"}
    if "server_dict" in data:
        server_dict = (data.get("server_dict") or "").strip() or None
    if "prefer_server_dict" in data:
        prefer = _truthy(data.get("prefer_server_dict"))

    if server_dict and not os.path.isfile(server_dict):
        return {"ok": False, "error": "字典文件不存在：%s" % server_dict}

    workers, max_jobs, clamped = _clamp_concurrency(workers, max_jobs, cpu)
    old_max = state.max_concurrent_jobs
    with state.lock:
        state.default_workers = workers
        state.max_concurrent_jobs = max_jobs
        state.server_dict = server_dict
        state.prefer_server_dict = prefer
    if max_jobs != old_max:
        _resize_executor(state)

    out = _settings_public(state)
    if clamped:
        out["note"] = "已自动调整：%d × %d = %d，不超过 %d 核" % (
            workers, max_jobs, workers * max_jobs, cpu
        )
    return out


def _apply_server_dict(state, options):
    """请求未指定字典/候选时，按面板设置注入服务端字典。"""
    if not state.server_dict or not state.prefer_server_dict:
        return options
    if options.get("dict") or options.get("wordlist") or options.get("candidates"):
        return options
    options = dict(options)
    options["dict"] = state.server_dict
    return options


def _run_job(state, job_id, zip_bytes, options):
    with state.lock:
        job = state.jobs.get(job_id)
        if not job:
            return
        job["status"] = "running"
        job["status_text"] = _STATUS_LABEL["running"]
        job["message"] = "正在解压并字典恢复"
        job["started_at"] = time.time()
        state.touch(job["started_at"])

    def on_progress(tried, rate, elapsed):
        with state.lock:
            j = state.jobs.get(job_id)
            if not j:
                return
            j["tried"] = tried
            j["rate"] = round(rate, 2)
            j["elapsed"] = round(elapsed, 2)
            j["message"] = "正在进行：已尝试 %d，速度 %.1f/s" % (tried, rate)
            state.touch()
        sys.stderr.write(
            "[job %s] tried=%d rate=%.1f/s\n" % (job_id[:8], tried, rate)
        )

    try:
        result = recover_from_zip(zip_bytes, options=options, on_progress=on_progress)
        with state.lock:
            job = state.jobs.get(job_id)
            if not job:
                return
            finished = time.time()
            results = result.get("results") or []
            job["finished_at"] = finished
            job["results"] = results
            job["wallets"] = result.get("wallets") or [_result_brief(r) for r in results]
            job["folders"] = result.get("folders")
            job["found"] = bool(result.get("found_any"))
            job["found_count"] = int(result.get("found_count") or sum(1 for r in results if r.get("found")))
            job["total_count"] = int(result.get("total_count") or len(results))
            # 顶层 wallet_name：列出全部钱包（含未命中），避免只显示一个类型名
            job["wallet_name"] = result.get("wallet_name") or _summarize_wallet_names(results)
            job["status"] = "completed"
            job["status_text"] = _STATUS_LABEL["completed"]
            state.last_job_finished_at = finished
            state.touch(finished)
            hits = [r for r in results if r.get("found")]
            notes = [r.get("note") or r.get("error") for r in results
                     if (r.get("note") or r.get("error"))]
            if hits:
                # 兼容旧客户端：顶层 password 仍取首个命中；完整按钱包看 results/wallets
                hit = hits[0]
                job["password"] = hit.get("password")
                job["keystore"] = hit.get("keystore")
                job["plaintext_utf8"] = hit.get("plaintext_utf8")
                job["plaintext_hex"] = hit.get("plaintext_hex")
                job["tried"] = hit.get("tried", job.get("tried", 0))
                job["elapsed"] = hit.get("elapsed", job.get("elapsed", 0))
                msg = "已完成：%d/%d 个钱包已恢复" % (
                    job["found_count"], job["total_count"]
                )
                if notes:
                    msg += "；未命中原因：" + " | ".join(notes)
                job["message"] = msg
            else:
                job["password"] = None
                if results:
                    msg = "已完成：%d 个钱包均未命中" % len(results)
                    if notes:
                        msg += "；原因：" + " | ".join(notes)
                    job["message"] = msg
                else:
                    job["message"] = "已完成：未找到匹配密码"
    except Exception as e:
        with state.lock:
            job = state.jobs.get(job_id)
            if not job:
                return
            finished = time.time()
            job["status"] = "failed"
            job["status_text"] = _STATUS_LABEL["failed"]
            job["error"] = str(e)
            job["message"] = "失败：%s" % e
            job["finished_at"] = finished
            state.last_job_finished_at = finished
            state.touch(finished)


def _parse_recover_request(handler, state, ctype, body):
    """解析 POST /recover，返回 (zip_bytes, options) 或抛错/返回错误 tuple。"""
    if "multipart/form-data" in ctype:
        fields, files = parse_multipart(ctype, body)
        provided = handler._extract_key(fields)
        if not handler._auth_ok(provided):
            return None, None, (401, {"ok": False, "error": "invalid or missing API key"})
        zip_bytes = None
        raw_name = None
        raw_data = None
        for fname in ("file", "zip", "upload", "wallet", "backup"):
            if fname in files:
                zip_bytes = files[fname][1]
                raw_name = files[fname][0]
                break
        if zip_bytes is None:
            for _fn, data in files.items():
                if data[:2] == b"PK" or (_fn and _fn.lower().endswith(".zip")):
                    zip_bytes = data
                    raw_name = _fn
                    break
                if raw_data is None and data:
                    raw_data = data
                    raw_name = raw_name or _fn
        # 直接上传单个钱包文件（钥匙串 JSON / main.sqlite3 / wallet），无需压缩包
        if zip_bytes is None and raw_data is not None:
            zip_bytes = _wrap_raw_as_zip(raw_name, raw_data)
        options = {
            "workers": fields.get("workers", state.default_workers),
            "batch_size": fields.get("batch_size", 8),
            "mutate": _truthy(fields.get("mutate")),
            "min": fields.get("min", 1),
            "max": fields.get("max", 64),
            "skip": fields.get("skip", 0),
            "limit": fields.get("limit", 0),
            "progress": fields.get("progress", 50),
            "encoding": fields.get("encoding", "utf-8"),
            "dict": fields.get("dict") or fields.get("wordlist"),
            "candidates": fields.get("candidates"),
            "all": _truthy(fields.get("all")),
            "by_folder": _truthy_default(fields.get("by_folder"), True),
        }
        return zip_bytes, _apply_server_dict(state, options), None

    if "application/json" in ctype or (body[:1] in (b"{", b"[") if body else False):
        req = json.loads(body.decode("utf-8") or "{}")
        provided = handler._extract_key(req)
        if not handler._auth_ok(provided):
            return None, None, (401, {"ok": False, "error": "invalid or missing API key"})
        b64 = req.get("zip_base64") or req.get("zip") or req.get("file_base64")
        raw_b64 = req.get("keystore_base64")
        raw_name = req.get("filename") or req.get("keystore")
        if not b64 and not raw_b64:
            return None, None, (400, {
                "ok": False,
                "error": "缺少 zip：请用 multipart 上传 file，或 JSON 传 zip_base64（单个钱包文件用 keystore_base64+filename）",
            })
        if b64:
            if isinstance(b64, str) and b64.startswith("data:") and "," in b64:
                b64 = b64.split(",", 1)[1]
            zip_bytes = base64.b64decode(b64)
        else:
            raw = raw_b64
            if isinstance(raw, str) and raw.startswith("data:") and "," in raw:
                raw = raw.split(",", 1)[1]
            zip_bytes = _wrap_raw_as_zip(raw_name or 'keystore.json', base64.b64decode(raw))
        options = {
            "workers": req.get("workers", state.default_workers),
            "batch_size": req.get("batch_size", 8),
            "mutate": bool(req.get("mutate", False)),
            "min": req.get("min", 1),
            "max": req.get("max", 64),
            "skip": req.get("skip", 0),
            "limit": req.get("limit", 0),
            "progress": req.get("progress", 50),
            "encoding": req.get("encoding", "utf-8"),
            "dict": req.get("dict") or req.get("wordlist"),
            "candidates": req.get("candidates"),
            "all": bool(req.get("all", False)),
            "by_folder": bool(req.get("by_folder", True)),
        }
        return zip_bytes, _apply_server_dict(state, options), None

    if "application/zip" in ctype or "application/octet-stream" in ctype:
        provided = handler._extract_key()
        if not handler._auth_ok(provided):
            return None, None, (401, {"ok": False, "error": "invalid or missing API key"})
        return body, _apply_server_dict(state, {"workers": state.default_workers, "progress": 50, "by_folder": True}), None

    provided = handler._extract_key()
    if not handler._auth_ok(provided):
        return None, None, (401, {"ok": False, "error": "invalid or missing API key"})
    return None, None, (400, {
        "ok": False,
        "error": "请使用 multipart/form-data 上传 zip，或 JSON(zip_base64)",
    })


def make_handler(state):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

        def _apply_cors(self):
            origin = self.headers.get("Origin")
            # 反射任意来源，兼容管理后台跨域（勿与 * 同时带 Credentials）
            if origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Credentials", "true")
                self.send_header("Vary", "Origin")
            else:
                self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            req_headers = self.headers.get("Access-Control-Request-Headers")
            self.send_header(
                "Access-Control-Allow-Headers",
                req_headers or "Content-Type, X-API-Key, Authorization, Accept, Origin, X-Requested-With",
            )
            self.send_header("Access-Control-Expose-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")

        def _send(self, code, obj, headers=None):
            try:
                body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
            except Exception as e:
                body = json.dumps({"ok": False, "error": "json encode failed: %s" % e}).encode("utf-8")
                code = 500
            self.send_response(code)
            self._apply_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Connection", "close")
            if headers:
                for k, v in headers.items():
                    self.send_header(k, v)
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

        def _send_html(self, code, html):
            body = html.encode("utf-8")
            self.send_response(code)
            self._apply_cors()
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Connection", "close")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

        def do_OPTIONS(self):
            self.send_response(204)
            self._apply_cors()
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()

        def handle_one_request(self):
            try:
                super().handle_one_request()
            except Exception as e:
                sys.stderr.write("[API handler error] %s\n" % e)
                try:
                    self._send(500, {"ok": False, "error": str(e)})
                except Exception:
                    pass

        def _read_body(self):
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length <= 0:
                return b""
            # 限制上传 200MB，避免异常大包
            if length > 200 * 1024 * 1024:
                raise ValueError("上传过大（>%d bytes）" % (200 * 1024 * 1024))
            return self.rfile.read(length)

        def _extract_key(self, fields=None):
            key = self.headers.get("X-API-Key") or ""
            if not key:
                auth = self.headers.get("Authorization", "")
                if auth.lower().startswith("bearer "):
                    key = auth[7:].strip()
                elif auth.lower().startswith("key "):
                    key = auth[4:].strip()
            # 也允许 ?key=
            if not key:
                qs = parse_qs(urlparse(self.path).query)
                if qs.get("key"):
                    key = qs["key"][0]
                elif qs.get("api_key"):
                    key = qs["api_key"][0]
            if fields:
                key = key or fields.get("key") or fields.get("api_key") or fields.get("apiKey") or ""
            return (key or "").strip()

        def _auth_ok(self, provided_key):
            return _constant_time_eq(provided_key, state.api_key)

        def do_GET(self):
            parsed = urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"
            if path == "/health":
                self._send(200, {
                    "ok": True,
                    "service": "recover_wallet",
                    "auth": "X-API-Key / form key / JSON key / ?key=",
                    "usage": "POST /recover 立即返回 job_id；GET /status/<id> 查进度与密码",
                })
                return

            # 管理后台（单页仪表盘）：无需 Key，页面内自行输入 Key 调用接口
            if path in ("/", "/admin", "/dashboard", "/ui"):
                self._send_html(200, _DASHBOARD_HTML)
                return

            provided = self._extract_key()
            if not self._auth_ok(provided):
                self._send(401, {"ok": False, "error": "invalid or missing API key"})
                return

            # 服务端 API Key（鉴权后返回，供管理后台展示）
            if path == "/apikey":
                self._send(200, {
                    "ok": True,
                    "api_key": state.api_key,
                    "masked": _mask_key(state.api_key),
                })
                return

            # 爆破设置：并发、字典（管理后台可读写）
            if path == "/settings":
                self._send(200, _settings_public(state))
                return

            if path == "/info":
                self._send(200, {
                    "ok": True,
                    "cpu_count": _cpu_count(),
                    "default_workers": state.default_workers,
                    "endpoints": {
                        "GET /": "管理后台仪表盘（无需 Key）",
                        "GET /health": "无需 Key",
                        "GET /info": "需 Key",
                        "GET /apikey": "需 Key，返回服务端 API Key",
                        "GET /settings": "需 Key，查看爆破设置（进程数/并发数/字典）",
                        "POST /settings": "需 Key，修改爆破设置",
                        "GET /status": "需 Key，总览：空闲/忙碌、未结束任务、空闲时长、成功率",
                        "GET /status/<job_id>": "需 Key，单任务状态/进度/密码",
                        "GET /active": "需 Key，仅未结束任务",
                        "GET /jobs": "需 Key，全部任务",
                        "POST /recover": "需 Key + zip，异步启动，立即返回 job_id；默认 by_folder=1 按顶层文件夹逐个恢复",
                    },
                    "status_values": _STATUS_LABEL,
                })
                return

            # 总览：空闲/忙碌 + 未结束任务 + 空闲时长
            if path == "/status":
                qs = parse_qs(parsed.query)
                job_id = (qs.get("job_id") or qs.get("id") or [None])[0]
                if job_id:
                    with state.lock:
                        job = state.jobs.get(job_id)
                        if not job:
                            self._send(404, {"ok": False, "error": "job not found", "job_id": job_id})
                            return
                        payload = _job_public(job, include_ok=True)
                    self._send(200, payload)
                    return
                self._send(200, _collect_overview(state))
                return

            if path == "/active":
                overview = _collect_overview(state)
                self._send(200, {
                    "ok": True,
                    "state": overview["state"],
                    "state_text": overview["state_text"],
                    "idle_seconds": overview["idle_seconds"],
                    "idle_text": overview["idle_text"],
                    "busy_seconds": overview["busy_seconds"],
                    "busy_text": overview["busy_text"],
                    "count": overview["counts"]["active"],
                    "crack_count": overview["crack_count"],
                    "try_count": overview["try_count"],
                    "try_count_active": overview["try_count_active"],
                    "success_count": overview["success_count"],
                    "success_rate": overview["success_rate"],
                    "success_rate_text": overview["success_rate_text"],
                    "current_rate": overview["current_rate"],
                    "stats": overview["stats"],
                    "active_jobs": overview["active_jobs"],
                    "message": overview["message"],
                })
                return

            if path == "/jobs":
                qs = parse_qs(parsed.query)
                only_active = _truthy((qs.get("active") or ["0"])[0])
                with state.lock:
                    items = list(state.jobs.values())
                if only_active:
                    items = [j for j in items if j.get("status") in _ACTIVE_STATUSES]
                items = [_job_public(j) for j in items]
                items.sort(key=lambda x: x.get("created_at") or 0, reverse=True)
                self._send(200, {
                    "ok": True,
                    "count": len(items),
                    "jobs": items,
                })
                return

            # /status/<id> 或 /jobs/<id>
            job_id = None
            if path.startswith("/status/") or path.startswith("/jobs/"):
                job_id = path.split("/", 2)[2]
            elif path == "/job":
                qs = parse_qs(parsed.query)
                job_id = (qs.get("job_id") or qs.get("id") or [None])[0]

            if job_id:
                with state.lock:
                    job = state.jobs.get(job_id)
                    if not job:
                        self._send(404, {"ok": False, "error": "job not found", "job_id": job_id})
                        return
                    payload = _job_public(job, include_ok=True)
                self._send(200, payload)
                return

            self._send(404, {"ok": False, "error": "not found"})

        def _handle_settings_post(self):
            ctype = self.headers.get("Content-Type", "")
            try:
                body = self._read_body()
            except Exception as e:
                self._send(400, {"ok": False, "error": "请求读取失败: %s" % e})
                return
            data = {}
            if "application/json" in ctype or (body[:1] in (b"{", b"[") if body else False):
                try:
                    data = json.loads(body.decode("utf-8") or "{}")
                except Exception as e:
                    self._send(400, {"ok": False, "error": "JSON 解析失败: %s" % e})
                    return
            elif "multipart/form-data" in ctype:
                data, _files = parse_multipart(ctype, body)
            elif body:
                qs = parse_qs(body.decode("utf-8", "ignore"))
                data = {k: v[0] for k, v in qs.items()}

            provided = self._extract_key(data)
            if not self._auth_ok(provided):
                self._send(401, {"ok": False, "error": "invalid or missing API key"})
                return
            result = _update_settings(state, data)
            self._send(200 if result.get("ok") else 400, result)

        def do_POST(self):
            path = urlparse(self.path).path.rstrip("/") or "/"

            if path == "/settings":
                self._handle_settings_post()
                return

            if path != "/recover":
                provided = self._extract_key()
                if not self._auth_ok(provided):
                    self._send(401, {"ok": False, "error": "invalid or missing API key"})
                    return
                self._send(404, {"ok": False, "error": "not found"})
                return

            ctype = self.headers.get("Content-Type", "")
            try:
                body = self._read_body()
                zip_bytes, options, err = _parse_recover_request(self, state, ctype, body)
            except Exception as e:
                self._send(400, {"ok": False, "error": "请求解析失败: %s" % e})
                return

            if err:
                self._send(err[0], err[1])
                return
            if not zip_bytes:
                self._send(400, {"ok": False, "error": "未收到 zip 文件内容"})
                return
            if zip_bytes[:2] != b"PK":
                self._send(400, {"ok": False, "error": "上传内容不是有效的 zip（缺少 PK 头）"})
                return

            job_id = uuid.uuid4().hex
            now = time.time()
            job = {
                "id": job_id,
                "status": "pending",
                "status_text": _STATUS_LABEL["pending"],
                "message": "已接收，排队启动",
                "created_at": now,
                "started_at": None,
                "finished_at": None,
                "tried": 0,
                "rate": 0,
                "elapsed": 0,
                "found": False,
                "found_count": 0,
                "total_count": 0,
                "password": None,
                "wallet_name": None,
                "keystore": None,
                "plaintext_utf8": None,
                "plaintext_hex": None,
                "results": None,
                "wallets": None,
                "folders": None,
                "error": None,
            }
            with state.lock:
                state.jobs[job_id] = job
                state.touch(now)

            # 多线程并发调度：提交到线程池（超出并发上限的任务排队等待）
            future = state.executor.submit(_run_job, state, job_id, zip_bytes, options)
            with state.lock:
                state.job_futures[job_id] = future
            sys.stderr.write("[API] 已创建任务 %s，后台恢复中\n" % job_id)

            # 立即返回，避免浏览器 Failed to fetch 超时
            self._send(202, {
                "ok": True,
                "job_id": job_id,
                "status": "pending",
                "status_text": "等待中",
                "message": "已接收 zip，正在后台恢复。请轮询 GET /status/%s 或 GET /status 看总览" % job_id,
                "poll_url": "/status/%s" % job_id,
                "overview_url": "/status",
            })

    return Handler


def serve_api(host, port, api_key, workers=None, max_concurrent_jobs=None, dict_path=None):
    state = _ApiState()
    state.api_key = api_key
    state.default_workers = workers or _cpu_count()
    # 并发任务上限：默认按 CPU 核数 / 每任务进程数，避免多任务争抢 CPU 超卖
    if max_concurrent_jobs and max_concurrent_jobs > 0:
        max_jobs = max_concurrent_jobs
    else:
        max_jobs = max(1, _cpu_count() // max(1, state.default_workers))
    # 自动保证 workers * max_jobs <= CPU 核数（超出则调小 workers）
    state.default_workers, state.max_concurrent_jobs, clamped = _clamp_concurrency(
        state.default_workers, max_jobs
    )
    # 服务端默认字典（管理后台可改）
    state.server_dict = resolve_server_dict(dict_path)
    # 多线程并发调度：线程池负责同时跑多个任务，每个任务内部再用多进程爆破
    state.executor = ThreadPoolExecutor(
        max_workers=state.max_concurrent_jobs,
        thread_name_prefix="recover-job",
    )
    handler = make_handler(state)
    httpd = ThreadingHTTPServer((host, port), handler)
    print("=" * 60)
    print("recover_wallet API 已启动（异步：key + zip -> job_id）")
    print("  listen : http://%s:%d" % (host, port))
    print("  管理后台: http://%s:%d/  (浏览器打开，查看运行情况/成功率/API Key/设置字典)" % (host, port))
    print("  auth   : Header X-API-Key / form key / JSON key / ?key=")
    print("  key    : %s...%s  (完整见 api_key.txt)" % (api_key[:4], api_key[-4:]))
    print("  workers: %d (默认进程数/任务)" % state.default_workers)
    print("  并发   : %d (最多同时运行的任务数，超出排队)" % state.max_concurrent_jobs)
    print("  乘积   : %d × %d = %d (<= %d 核)%s" % (
        state.default_workers, state.max_concurrent_jobs,
        state.default_workers * state.max_concurrent_jobs, _cpu_count(),
        "  [已自动调整]" if clamped else ""))
    print("  字典   : %s" % (state.server_dict or "(未配置，将用 zip 内字典)"))
    print("  流程   : 校验key -> 收zip -> 立即返回job_id -> 后台恢复")
    print("  总览   : GET /status  => 空闲/忙碌、未结束任务、空闲时长、成功率")
    print("  设置   : GET/POST /settings  => 进程数、并发数、字典")
    print("  单任务 : GET /status/<job_id>  => running/completed + password")
    print("  进行中 : GET /active")
    print("  API Key: GET /apikey  => 服务端 API Key")
    print("=" * 60)
    print("前端建议:")
    print("  1) POST /recover 拿 job_id")
    print("  2) 轮询 GET /status 或 GET /status/<job_id>")
    print("  3) status=completed 时读 password")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止 API 服务")
    finally:
        httpd.server_close()
        if state.executor is not None:
            state.executor.shutdown(wait=False)
    return 0


# ---------------------------------------------------------------------------
# 9) CLI / 默认启动 API
# ---------------------------------------------------------------------------
def main(argv):
    ap = argparse.ArgumentParser(
        description="imToken / Web3 keystore 恢复：默认启动 API（外部传 key+zip）；本地爆破用 --cli"
    )
    ap.add_argument('-k', '--keystore', default=None,
                    help='[--cli] 钱包文件路径（Web3 keystore / MetaMask 保险库 / iOS 钥匙串导出）')
    ap.add_argument('-d', '--dict', default=None,
                    help='字典文件（CLI 或服务端默认字典）')
    ap.add_argument('--candidates', help='[--cli] 空格分隔候选密码')
    ap.add_argument('--mutate', action='store_true', help='对字典词做常见变形')
    ap.add_argument('--min', type=int, default=1, help='候选最小长度')
    ap.add_argument('--max', type=int, default=64, help='候选最大长度')
    ap.add_argument('--skip', type=int, default=0, help='跳过前 N 个候选')
    ap.add_argument('--limit', type=int, default=0, help='最多尝试 N 个候选（0=不限）')
    ap.add_argument('--progress', type=int, default=100, help='每 N 个候选打印一次进度')
    ap.add_argument('--encoding', default='utf-8', help='字典文件编码')
    ap.add_argument('--out', default='found_password.txt', help='命中后结果保存文件')
    ap.add_argument('-w', '--workers', type=int, default=0,
                    help='进程数（默认=CPU 核数）')
    ap.add_argument('--batch-size', type=int, default=8,
                    help='每个子进程一次处理的候选数')
    ap.add_argument('--selftest', action='store_true', help='运行算法自检后退出')
    # API（默认模式）
    ap.add_argument('--serve', action='store_true',
                    help='启动 HTTP API（无参数时默认就是此模式）')
    ap.add_argument('--cli', action='store_true',
                    help='本地 CLI 直接爆破（不走 API、不校验外部 key）')
    ap.add_argument('--host', default='0.0.0.0',
                    help='API 监听地址（默认 0.0.0.0 允许外部/局域网；仅本机用 127.0.0.1）')
    ap.add_argument('--port', type=int, default=8787, help='API 端口（默认 8787）')
    ap.add_argument('--max-concurrent-jobs', type=int, default=0,
                    help='最多同时运行的任务数（默认=CPU核数/进程数；0 表示自动）')
    ap.add_argument('--api-key', default=None, help='服务端校验用的 API Key')
    ap.add_argument('--api-key-file', default=_DEFAULT_API_KEY_FILE,
                    help='API Key 文件路径（默认 api_key.txt）')
    ap.add_argument('--gen-api-key', action='store_true', help='生成新的 API Key 后退出')
    args = ap.parse_args(argv)

    if args.selftest:
        return selftest()

    if args.gen_api_key:
        key, path = generate_api_key(args.api_key_file)
        print("已生成 API Key 并保存到:", path)
        print("KEY =", key)
        print("外部调用时放入 Header X-API-Key 或表单字段 key")
        return 0

    workers = args.workers if args.workers > 0 else _cpu_count()

    # 默认启动 API；只有显式 --cli（或旧用法带了 -k）才走本地爆破
    use_cli = args.cli or (args.keystore is not None) or (args.candidates is not None)
    if not use_cli or args.serve:
        api_key = load_api_key(args.api_key, args.api_key_file)
        if not api_key:
            key, path = generate_api_key(args.api_key_file)
            print("[!] 未提供 API Key，已自动生成并写入:", path)
            print("[!] KEY =", key)
            api_key = key
        else:
            print("[*] 已加载 API Key（来自参数/环境变量/api_key.txt）")
        return serve_api(args.host, args.port, api_key, workers=workers,
                         max_concurrent_jobs=args.max_concurrent_jobs,
                         dict_path=args.dict)

    if not args.keystore:
        args.keystore = _find_default_keystore()
    if not args.keystore:
        ap.error("缺少 -k <钱包文件或目录>（且未在 Documents/walletsV2 找到 .json）")

    if os.path.isdir(args.keystore):
        wallets = find_wallets_in_dir(args.keystore)
        if not wallets:
            ap.error("目录内未找到可识别的钱包: %s" % args.keystore)
        wallet = wallets[0]
    else:
        wallet = detect_wallet_from_path(args.keystore)
    needs_dict = qb.needs_dict([wallet])
    if needs_dict and not args.dict and not args.candidates:
        args.dict = resolve_server_dict()
        if not args.dict:
            ap.error("需要提供 -d <字典文件> 或 --candidates \"...\"")

    print("=" * 60)
    print("CLI 本地模式（不校验外部 API Key）")
    print("keystore: ", args.keystore)
    print("钱包类型: ", wallet['kind'])
    print("钱包名  : ", wallet_display_name(wallet))
    if wallet['kind'] == 'metamask':
        vault = wallet['obj']
        iterations = 5000
        if vault.get('keyMetadata'):
            iterations = int(vault['keyMetadata'].get('params', {}).get('iterations', 5000))
        print("算法     : PBKDF2-SHA512(%d) + AES-256-CBC (lib=%s)" % (iterations, vault.get('lib')))
    elif wallet['kind'] == 'trust':
        _ks = wallet['obj']['keystore']
        crypto = _ks.get('crypto', _ks)
        print("算法     : %s + %s（密码来自钥匙串，无需字典）"
              % (crypto.get('kdf'), crypto.get('cipher')))
    elif wallet['kind'] in ('uniswap', 'coin98'):
        print("算法     : 明文存储（无需密码）")
    elif wallet['kind'] == 'bitpie':
        print("算法     : BIP39（熵 -> 助记词，无需密码/字典）")
    elif wallet['kind'] == 'tonkeeper':
        vault = wallet['obj']
        print("算法     : scrypt(N=%d r=%d p=%d) + secretbox(XSalsa20-Poly1305), kind=%s"
              % (vault.get('N', 16384), vault.get('r', 8), vault.get('p', 1), vault.get('kind')))
    elif wallet['kind'] == 'tokenpocket':
        print("算法     : SQLCipher（PBKDF2-SHA512/256000、SHA1/64000、SHA1/4000）；候选≤48 时自动全方案宽扫描")
    elif wallet['kind'] == 'okx':
        print("算法     : 明文 SQLite 钱包库（无需密码/字典）")
    else:
        crypto = wallet['obj'].get('crypto', wallet['obj'])
        kdf = crypto.get('kdf')
        cipher = crypto.get('cipher')
        c = crypto['kdfparams'].get('c')
        n = crypto['kdfparams'].get('n')
        print("KDF     : ", kdf, ("c=%d prf=%s" % (c, crypto['kdfparams'].get('prf'))) if c else ("n=%d r=%d p=%d" % (n, crypto['kdfparams'].get('r'), crypto['kdfparams'].get('p'))))
        print("cipher  : ", cipher)
    print("workers : ", workers, "  batch_size:", args.batch_size)
    print("=" * 60)

    if not needs_dict:
        stream = []
    elif args.candidates:
        stream = args.candidates.split()
    else:
        stream = iter_candidates(args.dict, args.encoding, args.mutate, args.min, args.max)

    def on_progress(tried, rate, elapsed):
        print(f"[进度] 已尝试 {tried} 个，速度 {rate:,.1f} 次/秒，已用 {timedelta(seconds=int(elapsed))}，进程数 {workers}",
              flush=True)

    result = recover_one_wallet(
        wallet, lambda: stream,
        workers=workers,
        batch_size=args.batch_size,
        skip=args.skip,
        limit=args.limit,
        progress=args.progress,
        on_progress=on_progress,
    )

    if result is None:
        note = (wallet.get('obj') or {}).get('_note')
        print("\n未找到可用的钱包数据（Uniswap 钥匙串里没有 mnemonic/privateKey，或字典未命中）。")
        if note:
            print("\n提示：", note)
        return 1

    print("\n" + "!" * 60)
    if result.get("password") is not None:
        print("!!! 找到密码：", repr(result["password"]))
    else:
        print("!!! 明文提取（无需密码）")
    print("!!! 用时：", timedelta(seconds=int(result["elapsed"])),
          "  尝试次数：", result["tried"], "  进程数：", result["workers"])
    print("!" * 60)
    if result.get("chain"):
        print("\n--- 链 ---")
        print(result["chain"])
    if result.get("address"):
        print("\n--- 地址 ---")
        print(result["address"])
    if result.get("mnemonic"):
        print("\n--- 助记词 ---")
        print(result["mnemonic"])
    if result.get("private_key"):
        print("\n--- 私钥 ---")
        print(result["private_key"])
    print("\n--- 解密后的钱包种子原文（UTF-8）---")
    if result.get("plaintext_utf8") is not None:
        print(result["plaintext_utf8"])
    else:
        print("(非 UTF-8 文本，hex 如下)")
        print(result["plaintext_hex"])

    with open(args.out, 'w', encoding='utf-8') as f:
        if result.get("password") is not None:
            f.write("password: %s\n" % result["password"])
        if result.get("address"):
            f.write("address: %s\n" % result["address"])
        if result.get("mnemonic"):
            f.write("mnemonic: %s\n" % result["mnemonic"])
        if result.get("private_key"):
            f.write("private_key: %s\n" % result["private_key"])
        if result.get("plaintext_hex"):
            f.write("decrypted_plaintext_hex: %s\n" % result["plaintext_hex"])
        if result.get("plaintext_utf8"):
            f.write("decrypted_plaintext_utf8:\n%s\n" % result["plaintext_utf8"])
    print("\n结果已保存到:", args.out)
    return 0


if __name__ == '__main__':
    # Windows 多进程需要 freeze_support
    from multiprocessing import freeze_support
    freeze_support()
    sys.exit(main(sys.argv[1:]))
