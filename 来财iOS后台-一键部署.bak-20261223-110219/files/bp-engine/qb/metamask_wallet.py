# -*- coding: utf-8 -*-
"""qb.metamask_wallet —— MetaMask 移动端保险库恢复插件。

文件特征（三种形态）：
- iOS 钥匙串导出（JSON 数组，含 acct=VAULT_BACKUP）
- 独立保险库文件（含 cipher/iv/salt/lib，lib=quick-crypto 或 original）
- redux-persist 存储（{"vault": "<JSON 字符串>"}）
恢复方式：PBKDF2-SHA512(iterations) + AES-256-CBC，字典多核爆破。
"""

import base64
import hashlib
import json
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

from . import common

KIND = 'metamask'
NAME = 'MetaMask'
NEEDS_DICT = True


def is_keychain_dump(obj):
    """是否为 iOS 钥匙串导出（JSON 数组，条目含 v_Data / acct 等字段）。"""
    if not isinstance(obj, list) or not obj:
        return False
    return any(isinstance(e, dict) and ('v_Data' in e or 'acct' in e or 'svce' in e) for e in obj)


def is_vault(obj):
    """是否为 MetaMask 移动端保险库（含 cipher/iv/salt/lib）。"""
    if not isinstance(obj, dict):
        return False
    return bool(obj.get('cipher') and obj.get('iv') and obj.get('salt') and 'lib' in obj)


def extract_vault(obj):
    """从钥匙串导出中提取 MetaMask VAULT_BACKUP 保险库；若已是保险库 dict 则原样返回。"""
    if is_vault(obj):
        return obj
    if not is_keychain_dump(obj):
        raise ValueError("不是钥匙串导出，也未包含 MetaMask 保险库")
    target = None
    for e in obj:
        if e.get('acct') == 'VAULT_BACKUP' or e.get('srvr') == 'VAULT_BACKUP':
            if 'metamask' in (e.get('agrp') or '').lower():
                target = e
                break
            if target is None:
                target = e
    if target is None or not target.get('v_Data'):
        raise ValueError("钥匙串导出中未找到 MetaMask VAULT_BACKUP 条目")
    v = target['v_Data']
    raw = base64.b64decode(v + '=' * (-len(v) % 4))
    return json.loads(raw.decode('utf-8'))


def is_persist(obj):
    """是否为 MetaMask 移动端 redux-persist 存储：{"vault": "<JSON 字符串>"}。"""
    if not isinstance(obj, dict):
        return False
    v = obj.get('vault')
    if not isinstance(v, str):
        return False
    try:
        inner = json.loads(v)
    except (json.JSONDecodeError, ValueError):
        return False
    return is_vault(inner)


def extract_persist(obj):
    """从 redux-persist 存储中取出 MetaMask 保险库 dict。"""
    v = obj.get('vault')
    inner = json.loads(v) if isinstance(v, str) else None
    if not is_vault(inner):
        raise ValueError("persist 存储中未找到 MetaMask 保险库")
    return inner


def detect(path, obj, root):
    """识别单个文件是否为 MetaMask 保险库。"""
    if is_keychain_dump(obj):
        try:
            vault = extract_vault(obj)
        except (ValueError, KeyError):
            return None
        return {'path': path, 'kind': KIND, 'obj': vault}
    if is_vault(obj):
        return {'path': path, 'kind': KIND, 'obj': obj}
    if is_persist(obj):
        try:
            vault = extract_persist(obj)
        except ValueError:
            return None
        return {'path': path, 'kind': KIND, 'obj': vault}
    return None


def display_name(wallet):
    return 'MetaMask'


def _try_batch(args):
    """子进程：对一批候选密码做 PBKDF2-SHA512 + AES-256-CBC 解密并判断命中。"""
    passwords, cipher_b64, iv_hex, salt_b64, iterations = args
    cipher_bytes = base64.b64decode(cipher_b64)
    iv_bytes = bytes.fromhex(iv_hex)
    salt_bytes = salt_b64.encode('utf-8')  # MetaMask 移动端把 base64 字符串当盐
    for pwd in passwords:
        key = hashlib.pbkdf2_hmac('sha512', pwd.encode('utf-8'), salt_bytes, iterations, 32)
        plain = common.aes256_cbc_decrypt(cipher_bytes, key, iv_bytes)
        if common._looks_like_keyring(plain):
            return pwd, len(passwords)
    return None, len(passwords)


def run_recover(vault, candidates, workers=None, batch_size=8, skip=0, limit=0,
                progress=100, on_progress=None):
    """MetaMask 移动端保险库字典爆破。命中返回 dict，否则返回 None。"""
    if workers is None or workers <= 0:
        workers = common.cpu_count()
    workers = max(1, int(workers))

    cipher_b64 = vault['cipher']
    iv_hex = vault['iv']
    salt_b64 = vault['salt']
    iterations = 5000
    if vault.get('keyMetadata'):
        iterations = int(vault['keyMetadata'].get('params', {}).get('iterations', 5000))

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

    if workers == 1:
        for cand in filtered():
            tried += 1
            key = hashlib.pbkdf2_hmac('sha512', cand.encode('utf-8'), salt_b64.encode('utf-8'), iterations, 32)
            plain = common.aes256_cbc_decrypt(base64.b64decode(cipher_b64), key, bytes.fromhex(iv_hex))
            if common._looks_like_keyring(plain):
                found = cand
                break
            if progress and tried % progress == 0 and on_progress:
                rate = tried / max(time.time() - t0, 1e-9)
                on_progress(tried, rate, time.time() - t0)
    else:
        task_args = (
            (batch, cipher_b64, iv_hex, salt_b64, iterations)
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
                pwd, n = done.result()
                tried += n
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

    key = hashlib.pbkdf2_hmac('sha512', found.encode('utf-8'), salt_b64.encode('utf-8'), iterations, 32)
    plain = common.aes256_cbc_decrypt(base64.b64decode(cipher_b64), key, bytes.fromhex(iv_hex))
    result = {
        "password": found,
        "tried": tried,
        "elapsed": elapsed,
        "plaintext_hex": plain.hex(),
        "workers": workers,
    }
    try:
        text = plain.decode('utf-8')
        result["plaintext_utf8"] = text
    except UnicodeDecodeError:
        text = None
        result["plaintext_utf8"] = None
    if text is not None:
        try:
            mnemonic = common._extract_mnemonic(json.loads(text))
            if mnemonic:
                result["mnemonic"] = mnemonic
        except (json.JSONDecodeError, ValueError):
            pass
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'], stream_factory(), workers=workers, batch_size=batch_size,
                       skip=skip, limit=limit, progress=progress, on_progress=on_progress)
