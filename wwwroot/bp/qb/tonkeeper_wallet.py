# -*- coding: utf-8 -*-
"""qb.tonkeeper_wallet —— Tonkeeper 移动端 (com.jbig.tonkeeper) 钥匙串恢复插件。

文件特征：iOS 钥匙串导出里 svce="mnemonics_vault_*"、acct="encrypted_chunk0" 的条目
（agrp=com.jbig.tonkeeper.shared）；v_Data 为 base64 的 JSON：
kind=encrypted-scrypt-tweetnacl。
恢复方式：scrypt(N=16384,r=8,p=1) 派生密钥 + tweetnacl secretbox
（XSalsa20-Poly1305），nonce 取 salt 前 24 字节；需字典爆破，解密结果即含助记词的 JSON。
"""

import base64
import binascii
import hashlib
import json
import struct
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

from . import common

KIND = 'tonkeeper'
NAME = 'Tonkeeper'
NEEDS_DICT = True

_TONKEEPER_AGR = 'com.jbig.tonkeeper'
_TONKEEPER_VAULT_PREFIX = 'mnemonics_vault_'
_SCRYPT_MAXMEM = 64 * 1024 * 1024
_MASK32 = 0xffffffff
_SALSA_SIGMA = (0x61707865, 0x3320646e, 0x79622d32, 0x6b206574)


def _rotl32(x, n):
    return ((x << n) | (x >> (32 - n))) & _MASK32


def _salsa20_rounds(x):
    """对 16 个 32 位小端 word 就地执行 20 轮 salsa20（无最终加法）。"""
    for _ in range(10):
        # column round
        x[4] ^= _rotl32((x[0] + x[12]) & _MASK32, 7)
        x[8] ^= _rotl32((x[4] + x[0]) & _MASK32, 9)
        x[12] ^= _rotl32((x[8] + x[4]) & _MASK32, 13)
        x[0] ^= _rotl32((x[12] + x[8]) & _MASK32, 18)
        x[9] ^= _rotl32((x[5] + x[1]) & _MASK32, 7)
        x[13] ^= _rotl32((x[9] + x[5]) & _MASK32, 9)
        x[1] ^= _rotl32((x[13] + x[9]) & _MASK32, 13)
        x[5] ^= _rotl32((x[1] + x[13]) & _MASK32, 18)
        x[14] ^= _rotl32((x[10] + x[6]) & _MASK32, 7)
        x[2] ^= _rotl32((x[14] + x[10]) & _MASK32, 9)
        x[6] ^= _rotl32((x[2] + x[14]) & _MASK32, 13)
        x[10] ^= _rotl32((x[6] + x[2]) & _MASK32, 18)
        x[3] ^= _rotl32((x[15] + x[11]) & _MASK32, 7)
        x[7] ^= _rotl32((x[3] + x[15]) & _MASK32, 9)
        x[11] ^= _rotl32((x[7] + x[3]) & _MASK32, 13)
        x[15] ^= _rotl32((x[11] + x[7]) & _MASK32, 18)
        # row round
        x[1] ^= _rotl32((x[0] + x[3]) & _MASK32, 7)
        x[2] ^= _rotl32((x[1] + x[0]) & _MASK32, 9)
        x[3] ^= _rotl32((x[2] + x[1]) & _MASK32, 13)
        x[0] ^= _rotl32((x[3] + x[2]) & _MASK32, 18)
        x[6] ^= _rotl32((x[5] + x[4]) & _MASK32, 7)
        x[7] ^= _rotl32((x[6] + x[5]) & _MASK32, 9)
        x[4] ^= _rotl32((x[7] + x[6]) & _MASK32, 13)
        x[5] ^= _rotl32((x[4] + x[7]) & _MASK32, 18)
        x[11] ^= _rotl32((x[10] + x[9]) & _MASK32, 7)
        x[8] ^= _rotl32((x[11] + x[10]) & _MASK32, 9)
        x[9] ^= _rotl32((x[8] + x[11]) & _MASK32, 13)
        x[10] ^= _rotl32((x[9] + x[8]) & _MASK32, 18)
        x[12] ^= _rotl32((x[15] + x[14]) & _MASK32, 7)
        x[13] ^= _rotl32((x[12] + x[15]) & _MASK32, 9)
        x[14] ^= _rotl32((x[13] + x[12]) & _MASK32, 13)
        x[15] ^= _rotl32((x[14] + x[13]) & _MASK32, 18)


def salsa20_block(x):
    """salsa20 核心：输入 16 word，返回 20 轮结果 + 原始值。"""
    o = list(x)
    _salsa20_rounds(x)
    return [(x[i] + o[i]) & _MASK32 for i in range(16)]


def hsalsa20(nonce16, key32):
    """crypto_core_hsalsa20：返回 32 字节 subkey。"""
    k = list(struct.unpack('<8I', key32))
    n = list(struct.unpack('<4I', nonce16))
    x = [_SALSA_SIGMA[0], k[0], k[1], k[2], k[3], _SALSA_SIGMA[1], n[0], n[1],
         n[2], n[3], _SALSA_SIGMA[2], k[4], k[5], k[6], k[7], _SALSA_SIGMA[3]]
    _salsa20_rounds(x)
    out = [x[0], x[5], x[10], x[15], x[6], x[7], x[8], x[9]]
    return struct.pack('<8I', *out)


def salsa20_stream_xor(data, key32, nonce8, counter=0):
    """用 salsa20 对 data 做 XOR 流加密（8 字节 nonce）。"""
    k = list(struct.unpack('<8I', key32))
    n = list(struct.unpack('<2I', nonce8))
    out = bytearray(len(data))
    pos = 0
    c = counter
    while pos < len(data):
        x = [_SALSA_SIGMA[0], k[0], k[1], k[2], k[3], _SALSA_SIGMA[1], n[0], n[1],
             c & _MASK32, (c >> 32) & _MASK32,
             _SALSA_SIGMA[2], k[4], k[5], k[6], k[7], _SALSA_SIGMA[3]]
        block = struct.pack('<16I', *salsa20_block(x))
        take = min(64, len(data) - pos)
        for i in range(take):
            out[pos + i] = data[pos + i] ^ block[i]
        pos += take
        c += 1
    return bytes(out)


def xsalsa20_stream(length, key32, nonce24):
    """XSalsa20 密钥流：先 hsalsa20 派生 subkey，再用 8 字节 nonce 生成流。"""
    sub = hsalsa20(nonce24[:16], key32)
    return salsa20_stream_xor(b'\x00' * length, sub, nonce24[16:24])


def poly1305(msg, key32):
    """Poly1305 一次性认证码（RFC 8439）。"""
    r = int.from_bytes(key32[:16], 'little') & 0x0ffffffc0ffffffc0ffffffc0fffffff
    s = int.from_bytes(key32[16:32], 'little')
    p = (1 << 130) - 5
    acc = 0
    for i in range(0, len(msg), 16):
        chunk = msg[i:i + 16]
        n = int.from_bytes(chunk + b'\x01', 'little')
        acc = ((acc + n) * r) % p
    acc = (acc + s) % (1 << 128)
    return acc.to_bytes(16, 'little')


def secretbox_open(box, nonce24, key32):
    """tweetnacl secretbox 解密：box = tag(16) || ciphertext，校验失败返回 None。"""
    if len(box) < 16:
        return None
    tag, ct = box[:16], box[16:]
    stream = xsalsa20_stream(32 + len(ct), key32, nonce24)
    if poly1305(ct, stream[:32]) != tag:
        return None
    return bytes(a ^ b for a, b in zip(ct, stream[32:]))


def secretbox_seal(msg, nonce24, key32):
    """tweetnacl secretbox 加密（用于自检往返）。"""
    stream = xsalsa20_stream(32 + len(msg), key32, nonce24)
    ct = bytes(a ^ b for a, b in zip(msg, stream[32:]))
    return poly1305(ct, stream[:32]) + ct


def is_keychain(obj):
    """是否为 Tonkeeper (com.jbig.tonkeeper) 的钥匙串导出。"""
    for e in common._keychain_entries(obj):
        svce = e.get('svce') or ''
        agrp = (e.get('agrp') or '').lower()
        if svce.startswith(_TONKEEPER_VAULT_PREFIX) or _TONKEEPER_AGR in agrp:
            return True
    return False


def extract_vault(obj):
    """从 Tonkeeper 钥匙串导出中提取助记词保险库参数。

    保险库条目 svce 以 "mnemonics_vault_" 开头、acct="encrypted_chunk0"，
    v_Data 为 base64 的 JSON（N/r/p/salt/ct/kind）。同时尽力取 TonProof 的
    TON 原始地址（acct="0:..."）。
    返回 {'N','r','p','salt','ct','kind','address'}。
    """
    vault_entry = None
    address = None
    for e in common._keychain_entries(obj):
        svce = e.get('svce') or ''
        acct = e.get('acct') or ''
        if svce.startswith(_TONKEEPER_VAULT_PREFIX) and acct == 'encrypted_chunk0':
            vault_entry = e
        elif address is None and acct.startswith('0:'):
            address = acct
    if vault_entry is None:
        raise ValueError("未找到 Tonkeeper 助记词保险库（svce=mnemonics_vault_*/acct=encrypted_chunk0）")
    raw = common._entry_secret(vault_entry)
    if not raw:
        raise ValueError("Tonkeeper 保险库条目缺少数据字段")
    try:
        decoded = base64.b64decode(raw + '=' * (-len(raw) % 4))
        parsed = json.loads(decoded.decode('utf-8'))
    except (binascii.Error, ValueError, UnicodeDecodeError):
        raise ValueError("Tonkeeper 保险库内容不是合法的 base64/JSON")
    if not isinstance(parsed, dict) or 'salt' not in parsed or 'ct' not in parsed:
        raise ValueError("Tonkeeper 保险库缺少 salt/ct 字段")
    return {
        'N': int(parsed.get('N', 16384)),
        'r': int(parsed.get('r', 8)),
        'p': int(parsed.get('p', 1)),
        'salt': parsed['salt'],
        'ct': parsed['ct'],
        'kind': parsed.get('kind'),
        'address': address,
    }


def detect(path, obj, root):
    """识别单个文件是否为 Tonkeeper 钥匙串导出。"""
    if not is_keychain(obj):
        return None
    try:
        vault = extract_vault(obj)
    except ValueError:
        return None
    return {'path': path, 'kind': KIND, 'obj': vault}


def display_name(wallet):
    return 'Tonkeeper'


def _try_batch(args):
    """子进程：对一批候选密码做 scrypt + secretbox 解密并判断命中。"""
    passwords, salt_hex, ct_hex, n, r, p = args
    salt = bytes.fromhex(salt_hex)
    ct = bytes.fromhex(ct_hex)
    nonce = salt[:24]  # Tonkeeper/TonDevWallet：nonce 取 salt 前 24 字节
    for pwd in passwords:
        try:
            key = hashlib.scrypt(pwd.encode('utf-8'), salt=salt, n=n, r=r, p=p,
                                 dklen=32, maxmem=_SCRYPT_MAXMEM)
        except (ValueError, MemoryError):
            continue
        plain = secretbox_open(ct, nonce, key)
        if plain is not None and common._looks_like_keyring(plain):
            return pwd, len(passwords)
    return None, len(passwords)


def run_recover(vault, candidates, workers=None, batch_size=8, skip=0, limit=0,
                progress=100, on_progress=None):
    """Tonkeeper 移动端保险库字典爆破。命中返回 dict，否则返回 None。"""
    if workers is None or workers <= 0:
        workers = common.cpu_count()
    workers = max(1, int(workers))

    salt_hex = vault['salt']
    ct_hex = vault['ct']
    n = int(vault.get('N', 16384))
    r = int(vault.get('r', 8))
    p = int(vault.get('p', 1))

    def filtered():
        skipped = 0
        yielded = 0
        for cand in candidates:
            if skipped < skip:
                skipped += 1
                continue
            yield cand
            yielded += 1
            if limit and yielded >= limit:
                return

    def _open(pwd):
        try:
            key = hashlib.scrypt(pwd.encode('utf-8'), salt=bytes.fromhex(salt_hex),
                                 n=n, r=r, p=p, dklen=32, maxmem=_SCRYPT_MAXMEM)
        except (ValueError, MemoryError):
            return None
        return secretbox_open(bytes.fromhex(ct_hex), bytes.fromhex(salt_hex)[:24], key)

    t0 = time.time()
    tried = 0
    found = None

    if workers == 1:
        for cand in filtered():
            tried += 1
            plain = _open(cand)
            if plain is not None and common._looks_like_keyring(plain):
                found = cand
                break
            if progress and tried % progress == 0 and on_progress:
                rate = tried / max(time.time() - t0, 1e-9)
                on_progress(tried, rate, time.time() - t0)
    else:
        task_args = (
            (batch, salt_hex, ct_hex, n, r, p)
            for batch in common._chunked(filtered(), batch_size)
        )
        stop = False
        with ProcessPoolExecutor(max_workers=workers) as pool:
            inflight = {}
            it = iter(task_args)
            prefetch = workers * 2
            for _ in range(prefetch):
                try:
                    a = next(it)
                except StopIteration:
                    break
                fut = pool.submit(_try_batch, a)
                inflight[fut] = len(a[0])
            while inflight and not stop:
                done = next(as_completed(list(inflight.keys())))
                inflight.pop(done)
                pwd, cnt = done.result()
                tried += cnt
                if pwd is not None:
                    found = pwd
                    stop = True
                    for f in inflight:
                        f.cancel()
                    break
                if progress and tried % progress < batch_size and on_progress:
                    rate = tried / max(time.time() - t0, 1e-9)
                    on_progress(tried, rate, time.time() - t0)
                if not stop:
                    try:
                        a = next(it)
                    except StopIteration:
                        continue
                    fut = pool.submit(_try_batch, a)
                    inflight[fut] = len(a[0])

    elapsed = time.time() - t0
    if found is None:
        return None

    plain = _open(found)
    result = {
        "password": found,
        "tried": tried,
        "elapsed": elapsed,
        "plaintext_hex": plain.hex() if plain is not None else '',
        "workers": workers,
    }
    text = None
    if plain is not None:
        try:
            text = plain.decode('utf-8')
        except UnicodeDecodeError:
            text = None
    result["plaintext_utf8"] = text
    if text is not None:
        try:
            mnemonic = common._extract_mnemonic(json.loads(text))
            if mnemonic:
                result["mnemonic"] = mnemonic
        except (json.JSONDecodeError, ValueError):
            pass
    if vault.get('address'):
        result["address"] = vault['address']
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'], stream_factory(), workers=workers, batch_size=batch_size,
                       skip=skip, limit=limit, progress=progress, on_progress=on_progress)
