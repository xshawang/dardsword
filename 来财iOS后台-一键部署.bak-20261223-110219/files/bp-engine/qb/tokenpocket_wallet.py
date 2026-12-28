# -*- coding: utf-8 -*-
"""qb.tokenpocket_wallet —— TokenPocket 移动端 (com.global.wallet.ios) 冷钱包恢复插件。

文件特征：Documents/db/main.sqlite3（加密 SQLite 主库，二进制，非 JSON），
常伴 Documents/F4SeCyr/<64hex>（37×16 字节，疑似每页 IV/盐的附属文件）。
恢复方式：已知明文攻击（KPA，明文首块应为 "SQLite format 3\\x00"）逐候选校验。

- 标准路径（大字典）：SQLCipher v4(SHA512/256000)、v3(SHA1/64000)、v1-v2(SHA1/4000)。
- 宽路径（候选数 ≤ _TP_WIDE_MAX，如用户直接提交若干密码）：
  同时尝试 raw 哈希键 / PBKDF2 多盐多迭代 / CBC(库头盐、F4SeCyr 页 IV) /
  CTR(CFB/OFB) / ECB / GCM-12B-IV / ChaCha20 / XSalsa20 等大量方案，
  命中后按命中的布局解整库并提取助记词/私钥/地址。

注意：本插件的识别基于文件路径与文件名（非 JSON 内容），故设置 DETECT_BY_PATH=True。
"""

import hashlib
import json
import os
import sqlite3
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

from . import common

KIND = 'tokenpocket'
NAME = 'TokenPocket'
NEEDS_DICT = True
DETECT_BY_PATH = True  # 识别依赖路径/文件名，先于 JSON 解析

# SQLCipher KDF 候选：(标签, PRF 算法, 迭代次数)。
# v4 默认 SHA512/256000，v3 默认 SHA1/64000，v1-v2 默认 SHA1/4000。
_TP_KDFS = (
    ("PBKDF2-HMAC-SHA512/256000", "sha512", 256000),
    ("PBKDF2-HMAC-SHA1/64000", "sha1", 64000),
    ("PBKDF2-HMAC-SHA1/4000", "sha1", 4000),
)
_TP_SQLITE_MAGIC = b"SQLite format 3\x00"

# 宽路径：候选数不超过该值时才做全方案扫描（每候选成本高）
_TP_WIDE_MAX = 48
# 宽路径 PBKDF2 迭代档（先便宜后贵）
_TP_WIDE_ITERS = (1, 10, 100, 1000, 2000, 4000, 5000, 8192, 10000, 16384, 20000,
                  32000, 64000, 100000, 128000, 210000, 256000, 512000)
_TP_NOTE = ("提示：已尝试 SQLCipher v1-v4 常见 KDF 及常见自定义方案均未命中。"
            "若密码无误，请重新导出 com.global.wallet.ios 的**完整容器**"
            "（尤其是 Library/Preferences/*.plist，其中通常存有盐/校验值）"
            "以及该 App 分组的**完整钥匙串**导出（PBVM2VS547.com.global.wallet.ios），"
            "以获取库密钥/盐。")


def is_tokenpocket_db(path, filename):
    """判断是否为 TokenPocket 的加密 SQLite 主库（Documents/db/main.sqlite3）。

    特征：文件名为 main.sqlite3/main.db、位于 Documents 目录下、且不是明文 SQLite
    （SQLCipher 加密库开头 16 字节为随机 salt，不含 SQLite 魔数）。
    """
    if filename.lower() not in ('main.sqlite3', 'main.db'):
        return False
    if 'documents' not in path.replace('\\', '/').lower():
        return False
    try:
        with open(path, 'rb') as f:
            head = f.read(16)
    except OSError:
        return False
    return len(head) == 16 and head != _TP_SQLITE_MAGIC


def _find_f4_file(db_path):
    """在 Documents 下查找 F4SeCyr/<hex> 附属文件（可缺失，返回 None）。"""
    db_dir = os.path.dirname(db_path)
    documents = os.path.dirname(db_dir)
    for base in (documents, db_dir):
        f4dir = os.path.join(base, 'F4SeCyr')
        if os.path.isdir(f4dir):
            for fn in sorted(os.listdir(f4dir)):
                p = os.path.join(f4dir, fn)
                if os.path.isfile(p):
                    return p
    return None


def _tp_kpa_key(pwd, salt, block):
    """对单个密码尝试各 SQLCipher KDF；命中（解出的首块 XOR salt == SQLite 魔数）返回密钥。

    SQLCipher 第 1 页前 16 字节为随机 salt，第 1 页 IV 即该 salt，
    故 AES-256-CBC 解密 db[16:32] 再 XOR salt 应得到明文头 "SQLite format 3\\x00"。
    """
    for _label, algo, iters in _TP_KDFS:
        key = hashlib.pbkdf2_hmac(algo, pwd.encode('utf-8'), salt, iters, 32)
        dec = common.aes256_decrypt_block(block, key)
        if bytes(a ^ b for a, b in zip(dec, salt)) == _TP_SQLITE_MAGIC:
            return key
    return None


def _try_batch(args):
    """子进程：对一批候选密码做 SQLCipher 已知明文攻击校验。"""
    passwords, salt_hex, block_hex = args
    salt = bytes.fromhex(salt_hex)
    block = bytes.fromhex(block_hex)
    for pwd in passwords:
        if _tp_kpa_key(pwd, salt, block) is not None:
            return pwd, len(passwords)
    return None, len(passwords)


def _tp_cbc_raw(ciphertext, key, iv):
    """AES-256-CBC 解密但不去除 PKCS7 填充（SQLCipher 逐页解密用）。"""
    out = bytearray()
    prev = iv
    for i in range(0, len(ciphertext) - len(ciphertext) % 16, 16):
        blk = ciphertext[i:i + 16]
        dec = common.aes256_decrypt_block(blk, key)
        out.extend(d ^ p for d, p in zip(dec, prev))
        prev = blk
    return bytes(out)


def _sqlcipher_extract(db, key):
    """用已知密钥解密 SQLCipher 数据库并尽力提取助记词/私钥/地址。

    兼容 1024/2048/4096 页大小：
      - 第 1 页：salt(16) + 密文(page_size-reserve-16) + [HMAC(reserve-16)]，IV=salt；
      - 其余页：密文(page_size-reserve) + IV(16) + HMAC(reserve-16)。
    页大小/保留字节数从解密出的第 1 页头部读取（偏移 16-17 页大小、20 保留字节数）。
    """
    salt = db[:16]
    head = _tp_cbc_raw(db[16:80], key, salt)
    if head[:16] != _TP_SQLITE_MAGIC:
        return None
    page_size = int.from_bytes(head[16:18], 'big')
    if page_size == 1:
        page_size = 65536
    reserve = head[20]
    if page_size < 512 or page_size % 16 or reserve >= page_size:
        return None
    n_pages = len(db) // page_size
    out = bytearray()
    for i in range(n_pages):
        start = i * page_size
        if i == 0:
            ct = db[16:16 + page_size - reserve]
            iv = salt
        else:
            ct = db[start:start + page_size - reserve]
            iv_off = start + page_size - reserve
            iv = db[iv_off:iv_off + 16]
        out.extend(_tp_cbc_raw(ct, key, iv))
    return _extract_wallet_data_from_sqlite(bytes(out))


def _f4_page_layout_extract(db, f4, key, mode):
    """按 F4SeCyr 每页 16 字节 IV 的布局解密整库（CBC / CTR），返回提取结果或 None。

    mode='cbc'：每页 AES-256-CBC，IV = f4[页*16:页*16+16]；
    mode='ctr'：每页 AES-256-CTR，计数器初值 = f4[页*16:页*16+16]（大端递增）。
    """
    if not f4 or len(db) % 4096:
        return None
    n_pages = len(db) // 4096
    if len(f4) < n_pages * 16:
        return None
    out = bytearray()
    for i in range(n_pages):
        ct = db[i * 4096:(i + 1) * 4096]
        iv = f4[i * 16:i * 16 + 16]
        if mode == 'cbc':
            out.extend(_tp_cbc_raw(ct, key, iv))
        else:
            counter = int.from_bytes(iv, 'big')
            for j in range(0, len(ct), 16):
                ks = common.aes256_encrypt_block(counter.to_bytes(16, 'big'), key)
                blk = ct[j:j + 16]
                out.extend(a ^ b for a, b in zip(blk, ks))
                counter = (counter + 1) & ((1 << 128) - 1)
    plain = bytes(out)
    if plain[:16] != _TP_SQLITE_MAGIC:
        return None
    page_size = int.from_bytes(plain[16:18], 'big')
    if page_size == 1:
        page_size = 65536
    if page_size < 512 or page_size % 16:
        return None
    # 只保留整数页
    n = (len(plain) // page_size) * page_size
    return _extract_wallet_data_from_sqlite(plain[:n])


def _extract_wallet_data_from_sqlite(plain):
    """把解密后的 SQLite 字节写入临时库，扫描各表提取助记词/私钥/地址。"""
    if not plain:
        return None
    tmp = None
    try:
        fd, tmp = tempfile.mkstemp(suffix='.sqlite')
        os.close(fd)
        with open(tmp, 'wb') as f:
            f.write(plain)
        conn = sqlite3.connect(tmp)
        try:
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
            tables = [r[0] for r in cur.fetchall()]
            mnemonic = private_key = address = None
            for t in tables:
                try:
                    cur.execute('SELECT * FROM "%s"' % str(t).replace('"', '""'))
                except sqlite3.DatabaseError:
                    continue
                cols = [d[0] for d in (cur.description or [])]
                for row in cur.fetchall():
                    for col, val in zip(cols, row):
                        if isinstance(val, (bytes, bytearray)):
                            try:
                                val = val.decode('utf-8')
                            except UnicodeDecodeError:
                                continue
                        if not isinstance(val, str) or not val:
                            continue
                        low = str(col).lower()
                        if mnemonic is None and ('mnemonic' in low or 'phrase' in low):
                            mnemonic = val
                        elif private_key is None and ('private' in low or 'secret' in low):
                            private_key = val
                        elif address is None and 'address' in low:
                            address = val
            return {'mnemonic': mnemonic, 'private_key': private_key,
                    'address': address, 'tables': tables}
        finally:
            conn.close()
    except (OSError, sqlite3.DatabaseError):
        return None
    finally:
        if tmp:
            try:
                os.remove(tmp)
            except OSError:
                pass


# ---------------------------------------------------------------------------
# 宽路径：小候选集时对每个密码做全方案 KPA 扫描
# ---------------------------------------------------------------------------

def _wide_kpa(cand, salt, block, block0, f4, f4name_hex):
    """对单个密码尝试大量密钥派生与加解密布局，命中返回 (scheme, key)。

    布局（均为 KPA，明文首块 == SQLite 魔数）：
      sqlcipher : D(db[16:32]) XOR db[:16]
      f4cbc     : D(db[0:16]) XOR f4[:16]
      f4ctr     : db[0:16] XOR E(f4[:16])        (CFB/OFB/CTR 首块同构)
      ecb       : D(db[0:16]) / D(db[16:32])
      gcm12     : db[0:16] XOR E(inc32(f4[:12]||1))
    """
    pws = []
    p = cand.encode('utf-8')
    pws.append(('raw', p))
    pws.append(('utf16le', cand.encode('utf-16-le')))
    pws.append(('sha256hex', hashlib.sha256(p).hexdigest().encode()))
    pws.append(('md5hex', hashlib.md5(p).hexdigest().encode()))

    keys = {}
    for tag, pw in pws:
        keys['%s/sha256' % tag] = hashlib.sha256(pw).digest()
        keys['%s/sha512[:32]' % tag] = hashlib.sha512(pw).digest()[:32]
        keys['%s/md5x2' % tag] = hashlib.md5(pw).digest() * 2
        keys['%s/keccak256' % tag] = common.keccak256(pw)
        keys['%s/sha1pad' % tag] = hashlib.sha1(pw).digest() + b'\x00' * 12
        if len(pw) == 32:
            keys['%s/raw32' % tag] = pw
        elif len(pw) < 32:
            keys['%s/pad32' % tag] = pw + b'\x00' * (32 - len(pw))
            if 32 % len(pw) == 0:
                keys['%s/repeat' % tag] = pw * (32 // len(pw))

    def check(key):
        dec = common.aes256_decrypt_block(block, key)
        if bytes(a ^ b for a, b in zip(dec, salt)) == _TP_SQLITE_MAGIC:
            return 'sqlcipher'
        if f4:
            dec0 = common.aes256_decrypt_block(block0, key)
            if bytes(a ^ b for a, b in zip(dec0, f4[:16])) == _TP_SQLITE_MAGIC:
                return 'f4cbc'
            if bytes(a ^ b for a, b in zip(block0, common.aes256_encrypt_block(f4[:16], key))) == _TP_SQLITE_MAGIC:
                return 'f4ctr'
            if bytes(a ^ b for a, b in zip(block0, common.aes256_encrypt_block(
                    (int.from_bytes(f4[:12], 'big') << 32 | 2).to_bytes(16, 'big'), key))) == _TP_SQLITE_MAGIC:
                return 'gcm12'
        if dec == _TP_SQLITE_MAGIC or common.aes256_decrypt_block(block0, key) == _TP_SQLITE_MAGIC:
            return 'ecb'
        return None

    for kname, key in keys.items():
        s = check(key)
        if s:
            return s, key

    # PBKDF2 网格（先便宜后贵；高迭代只试最可能的盐）
    f4name_b = bytes.fromhex(f4name_hex) if f4name_hex and len(f4name_hex) == 64 \
        else f4name_hex.encode('utf-8')
    salt_list = [(salt, 'dbsalt'), (f4[:16], 'f4salt')] if f4 else [(salt, 'dbsalt')]
    if f4name_b:
        salt_list.append((f4name_b, 'f4name'))
    salt_list.append((b'', 'empty'))
    for algo in ('sha1', 'sha256', 'sha512'):
        for it in _TP_WIDE_ITERS:
            for s, sname in salt_list:
                if it >= 20000 and sname in ('f4name', 'empty'):
                    continue  # 高迭代只试库头盐与 F4SeCyr 首块
                key = hashlib.pbkdf2_hmac(algo, p, s, it, 32)
                scheme = check(key)
                if scheme:
                    return 'pbkdf2-%s-%d/%s' % (algo, it, sname), key
    return None, None


def _wide_worker(args):
    cand, salt_hex, block_hex, block0_hex, f4_hex, f4name_hex = args
    salt = bytes.fromhex(salt_hex)
    block = bytes.fromhex(block_hex)
    block0 = bytes.fromhex(block0_hex)
    f4 = bytes.fromhex(f4_hex) if f4_hex else b''
    return _wide_kpa(cand, salt, block, block0, f4, f4name_hex)


def detect(path, obj, root):
    """识别单个文件是否为 TokenPocket 加密主库（基于路径/文件名）。"""
    if not is_tokenpocket_db(path, os.path.basename(path)):
        return None
    return {'path': path, 'kind': KIND,
            'obj': {'db_path': path, 'f4_path': _find_f4_file(path)}}


def display_name(wallet):
    return 'TokenPocket'


def run_recover(obj, candidates, workers=None, batch_size=8, skip=0, limit=0,
                progress=100, on_progress=None):
    """TokenPocket 冷钱包主库字典爆破（标准 SQLCipher KDF；小候选集自动走宽方案扫描）。"""
    db_path = obj.get('db_path')
    if not db_path:
        return None
    try:
        with open(db_path, 'rb') as f:
            db = f.read()
    except OSError:
        return None
    if len(db) < 48:
        return None
    salt = db[:16]
    block = db[16:32]
    salt_hex = salt.hex()
    block_hex = block.hex()

    f4 = b''
    f4_path = obj.get('f4_path') or _find_f4_file(db_path)
    if f4_path:
        try:
            with open(f4_path, 'rb') as f:
                f4 = f.read()
        except OSError:
            f4 = b''
    f4_hex = f4.hex() if f4 else ''
    f4name_hex = os.path.basename(f4_path) if f4_path and len(os.path.basename(f4_path)) == 64 else ''

    if workers is None or workers <= 0:
        workers = common.cpu_count()
    workers = max(1, int(workers))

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

    t0 = time.time()
    tried = 0
    found = None
    scheme = None
    key = None

    # 宽路径：候选数少（用户直接给出候选密码列表）时，逐密码全方案扫描
    head = []
    cand_iter = filtered()
    for cand in cand_iter:
        head.append(cand)
        if len(head) > _TP_WIDE_MAX:
            break
    if head and len(head) <= _TP_WIDE_MAX:
        task_args = ((cand, salt_hex, block_hex, db[0:16].hex(), f4_hex, f4name_hex)
                     for cand in head)
        with ProcessPoolExecutor(max_workers=min(workers, len(head))) as pool:
            for cand, res in zip(head, pool.map(_wide_worker, task_args, chunksize=1)):
                tried += 1
                if res and res[0]:
                    found, scheme, key = cand, res[0], res[1]
                    break
        elapsed = time.time() - t0
        if found is None:
            obj['_note'] = _TP_NOTE
            return None
        if scheme in ('f4cbc', 'f4ctr') and f4:
            data = _f4_page_layout_extract(db, f4, key, 'cbc' if scheme == 'f4cbc' else 'ctr')
            plain = json.dumps(data, ensure_ascii=False, indent=2) if data else None
            return {
                "password": found, "tried": tried, "elapsed": elapsed,
                "workers": workers, "scheme": scheme,
                "plaintext_hex": block.hex(), "plaintext_utf8": plain,
                **({"mnemonic": data['mnemonic']} if data and data.get('mnemonic') else {}),
                **({"address": data['address']} if data and data.get('address') else {}),
                **({"private_key": data['private_key']} if data and data.get('private_key') else {}),
            }
        if scheme == 'sqlcipher' or scheme is None:
            scheme = 'sqlcipher'
            if key is None:
                key = _tp_kpa_key(found, salt, block)
        # 其余布局（ecb/gcm12/pbkdf2 定制）暂时只能回退到 SQLCipher 布局尝试
        data = _sqlcipher_extract(db, key) if key is not None else None
        result = {
            "password": found,
            "tried": tried,
            "elapsed": elapsed,
            "workers": workers,
            "scheme": scheme,
            "plaintext_hex": block.hex(),
        }
        if data:
            result["plaintext_utf8"] = json.dumps(data, ensure_ascii=False, indent=2)
            if data.get('mnemonic'):
                result["mnemonic"] = data['mnemonic']
            if data.get('address'):
                result["address"] = data['address']
            if data.get('private_key'):
                result["private_key"] = data['private_key']
        else:
            result["plaintext_utf8"] = None
            result["note"] = ("密码校验已命中（布局=%s），但按 SQLite 页布局完整解密失败；"
                              "请提供 Library/Preferences plist 以确定完整格式。" % scheme)
        return result

    # 标准路径：大字典，只跑 SQLCipher 常见 KDF（v4/v3/v1-v2）
    remaining = head  # len(head) == _TP_WIDE_MAX + 1 时仍有剩余
    from itertools import chain
    stream = chain(remaining, cand_iter)

    if workers == 1:
        for cand in stream:
            tried += 1
            if _tp_kpa_key(cand, salt, block) is not None:
                found = cand
                break
            if progress and tried % progress == 0 and on_progress:
                rate = tried / max(time.time() - t0, 1e-9)
                on_progress(tried, rate, time.time() - t0)
    else:
        task_args = (
            (batch, salt_hex, block_hex)
            for batch in common._chunked(stream, batch_size)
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
        obj['_note'] = _TP_NOTE
        return None

    key = _tp_kpa_key(found, salt, block)
    result = {
        "password": found,
        "tried": tried,
        "elapsed": elapsed,
        "workers": workers,
        "scheme": 'sqlcipher',
        "plaintext_hex": block.hex(),
    }
    data = _sqlcipher_extract(db, key) if key is not None else None
    if data:
        result["plaintext_utf8"] = json.dumps(data, ensure_ascii=False, indent=2)
        if data.get('mnemonic'):
            result["mnemonic"] = data['mnemonic']
        if data.get('address'):
            result["address"] = data['address']
        if data.get('private_key'):
            result["private_key"] = data['private_key']
    else:
        result["plaintext_utf8"] = None
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'], stream_factory(), workers=workers, batch_size=batch_size,
                       skip=skip, limit=limit, progress=progress, on_progress=on_progress)

