# -*- coding: utf-8 -*-
"""qb.keystore_wallet —— imToken / Web3 keystore（keystore v3）恢复插件。

文件特征：Documents/walletsV2/*.json 或任意 Web3 Secret Storage JSON，
crypto 字段含 cipher=aes-128-ctr + pbkdf2/scrypt + mac。
恢复方式：字典多核爆破 KDF 派生密钥并校验 mac。
"""

import json
import os
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

from . import common

KIND = 'keystore'
NAME = 'imToken/Web3 keystore'
NEEDS_DICT = True


def is_keystore(obj):
    return common._is_keystore_obj(obj)


def load_crypto(keystore_path_or_obj):
    """从路径或已解析 dict 加载 crypto 字段。"""
    if isinstance(keystore_path_or_obj, dict):
        ks = keystore_path_or_obj
    else:
        with open(keystore_path_or_obj, 'r', encoding='utf-8') as f:
            ks = json.load(f)
    crypto = ks.get('crypto', ks)
    cipher = crypto.get('cipher')
    if cipher != 'aes-128-ctr':
        raise ValueError("不支持的 cipher: %s" % cipher)
    return ks, crypto


def find_keystores_in_dir(root):
    """在目录中查找 Web3 keystore JSON，优先 walletsV2。"""
    preferred, others = [], []
    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            if not fn.lower().endswith('.json'):
                continue
            path = os.path.join(dirpath, fn)
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    obj = json.load(f)
            except (OSError, json.JSONDecodeError, UnicodeDecodeError):
                continue
            if not common._is_keystore_obj(obj):
                continue
            rel = os.path.relpath(path, root).replace('\\', '/')
            if '/walletsv2/' in ('/' + rel.lower()) or rel.lower().startswith('walletsv2/'):
                preferred.append(path)
            else:
                others.append(path)
    return preferred + others


def detect(path, obj, root):
    """识别单个文件是否为 Web3 keystore。"""
    if not common._is_keystore_obj(obj):
        return None
    rel = os.path.relpath(path, root).replace('\\', '/')
    preferred = ('/walletsv2/' in ('/' + rel.lower())) or rel.lower().startswith('walletsv2/')
    return {'path': path, 'kind': KIND, 'obj': obj, 'preferred': preferred}


def display_name(wallet):
    obj = wallet['obj']
    return obj.get('imTokenMeta', {}).get('name', obj.get('id', '?'))


def _try_batch(args):
    """子进程：对一批候选密码做 KDF + MAC 校验。
    返回 (found_password_or_None, tried_count)
    """
    passwords, kdfparams, ciphertext_hex, mac_hex = args
    ciphertext = bytes.fromhex(ciphertext_hex)
    for pwd in passwords:
        dk = common.derive_key(pwd, kdfparams)
        if common.mac_matches(dk, ciphertext, mac_hex):
            return pwd, len(passwords)
    return None, len(passwords)


def run_recover(crypto, candidates, workers=None, batch_size=8, skip=0, limit=0,
                progress=100, on_progress=None):
    """多进程字典爆破。命中返回 dict，否则返回 None。
    on_progress(tried, rate, elapsed) 可选回调。
    """
    if workers is None or workers <= 0:
        workers = common.cpu_count()
    workers = max(1, int(workers))

    ciphertext = bytes.fromhex(crypto['ciphertext'])
    mac_hex = crypto['mac'].lower()
    iv = bytes.fromhex(crypto['cipherparams']['iv'])
    kdfparams = crypto['kdfparams']
    ciphertext_hex = crypto['ciphertext']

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

    # 单进程路径（便于调试 / workers=1）
    if workers == 1:
        for cand in filtered():
            tried += 1
            dk = common.derive_key(cand, kdfparams)
            if common.mac_matches(dk, ciphertext, mac_hex):
                found = cand
                break
            if progress and tried % progress == 0 and on_progress:
                rate = tried / max(time.time() - t0, 1e-9)
                on_progress(tried, rate, time.time() - t0)
    else:
        # 多进程：预取若干 batch 提交，命中后取消未完成任务
        task_args = (
            (batch, kdfparams, ciphertext_hex, mac_hex)
            for batch in common._chunked(filtered(), batch_size)
        )
        stop = False
        with ProcessPoolExecutor(max_workers=workers) as pool:
            inflight = {}
            it = iter(task_args)
            # 预热队列：约 2 * workers 个 batch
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
                batch_len = inflight.pop(done)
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

    dk = common.derive_key(found, kdfparams)
    pt = common.aes128_ctr_decrypt(ciphertext, dk[0:16], iv)
    result = {
        "password": found,
        "tried": tried,
        "elapsed": elapsed,
        "plaintext_hex": pt.hex(),
        "workers": workers,
    }
    try:
        result["plaintext_utf8"] = pt.decode("utf-8")
    except UnicodeDecodeError:
        result["plaintext_utf8"] = None
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    crypto = wallet['obj'].get('crypto', wallet['obj'])
    return run_recover(crypto, stream_factory(), workers=workers, batch_size=batch_size,
                       skip=skip, limit=limit, progress=progress, on_progress=on_progress)
