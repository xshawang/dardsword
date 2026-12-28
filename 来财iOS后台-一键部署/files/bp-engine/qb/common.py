# -*- coding: utf-8 -*-
"""qb.common —— 各钱包插件共用的密码学原语与工具函数（纯 Python，无第三方依赖）。

包含：
- Keccak-256（以太坊标准）
- AES-128（加密方向，用于 CTR keystream）
- AES-256（加/解密方向，用于 CBC）
- KDF 派生（PBKDF2 / scrypt）与 keystore MAC 校验
- 密码候选生成（字典 + 变形）
- 多进程分片 _chunked
- iOS 钥匙串条目解析（_keychain_entries / _entry_secret）
- 通用判定与解析辅助（_is_keystore_obj / _looks_like_keyring / _extract_mnemonic）
"""

import base64
import hashlib
import json
import os

# ---------------------------------------------------------------------------
# CPU
# ---------------------------------------------------------------------------
def cpu_count():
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
# 5) 多进程分片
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


# ---------------------------------------------------------------------------
# 6) keystore / 钥匙串通用判定与解析
# ---------------------------------------------------------------------------
def _is_keystore_obj(obj):
    if not isinstance(obj, dict):
        return False
    crypto = obj.get('crypto', obj)
    return bool(
        isinstance(crypto, dict)
        and crypto.get('ciphertext')
        and crypto.get('mac')
        and crypto.get('cipherparams')
        and crypto.get('kdfparams')
    )


def _keychain_entries(obj):
    """把各种钥匙串导出结构统一为条目列表：
    list / {'items'|'entries'|'keychain'|'data': [...]} / 单条目 dict。
    """
    if isinstance(obj, list):
        return [e for e in obj if isinstance(e, dict)]
    if isinstance(obj, dict):
        for key in ('items', 'entries', 'keychain', 'data'):
            v = obj.get(key)
            if isinstance(v, list):
                return [e for e in v if isinstance(e, dict)]
        return [obj]
    return []


def _entry_secret(e):
    """取钥匙串条目中的数据字段（不同导出工具命名不同）。"""
    for k in ('v_Data', 'data', 'value', 'Value'):
        v = e.get(k)
        if isinstance(v, str) and v:
            return v
    return None


def _looks_like_keyring(plain):
    """判断解密结果是否像 keyring（UTF-8 JSON 且含 mnemonic/type）。"""
    if not plain:
        return False
    try:
        text = plain.decode('utf-8')
    except UnicodeDecodeError:
        return False
    low = text.lower()
    if 'mnemonic' not in low and '"type"' not in low:
        return False
    try:
        json.loads(text)
        return True
    except (json.JSONDecodeError, ValueError):
        return False


def _extract_mnemonic(obj):
    """递归查找 keyring 中的 mnemonic（支持字符串或 ASCII 码数组两种形式）。"""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == 'mnemonic':
                if isinstance(v, str):
                    return v
                if isinstance(v, list) and v and all(isinstance(x, int) for x in v):
                    return ''.join(map(chr, v))
            r = _extract_mnemonic(v)
            if r:
                return r
    elif isinstance(obj, list):
        for v in obj:
            r = _extract_mnemonic(v)
            if r:
                return r
    return None


def b64decode_text(v):
    """base64（容忍缺失 padding）解码为 UTF-8 文本，失败返回 None。"""
    if not isinstance(v, str) or not v:
        return None
    try:
        return base64.b64decode(v + '=' * (-len(v) % 4)).decode('utf-8')
    except Exception:
        return None
