# -*- coding: utf-8 -*-
"""qb.trust_wallet —— Trust Wallet 移动端 (com.sixdays.trust) 恢复插件。

文件特征：iOS 钥匙串导出（acct = 'trustwallet' + keystore 文件名，v_Data 为
base64 的密码明文）配合 App 容器内 Documents/keystore/UTC--* 文件。
恢复方式：密码来自钥匙串，直接解密 keystore（keystore v3, type=mnemonic,
scrypt + aes-128-ctr），无需字典；解密结果即助记词。
"""

import base64
import json
import os

from . import common

KIND = 'trust'
NAME = 'Trust Wallet'
NEEDS_DICT = False

_TRUST_ACCT_PREFIX = 'trustwallet'


def is_keychain(obj):
    """是否为 Trust Wallet (com.sixdays.trust) 的钥匙串导出。"""
    for e in common._keychain_entries(obj):
        agrp = (e.get('agrp') or '').lower()
        acct = e.get('acct') or ''
        if 'com.sixdays.trust' in agrp or acct.startswith(_TRUST_ACCT_PREFIX):
            return True
    return False


def extract_passwords(obj):
    """从 Trust Wallet 钥匙串导出中提取密码表 {keystore文件名: 密码}。

    Trust Wallet 把每个 keystore 的密码以明文形式存进钥匙串：
    条目 acct = 'trustwallet' + keystore 文件名，v_Data(base64) 解码后即密码字符串。
    """
    passwords = {}
    for e in common._keychain_entries(obj):
        acct = e.get('acct') or ''
        if not acct.startswith(_TRUST_ACCT_PREFIX):
            continue
        name = acct[len(_TRUST_ACCT_PREFIX):]
        if not name.startswith('UTC--'):
            continue
        v = common._entry_secret(e)
        if not v:
            continue
        pwd = common.b64decode_text(v)
        if pwd:
            passwords[name] = pwd
    return passwords


def build_wallet(path, ks, password, name):
    """组装 trust 钱包条目。"""
    return {'path': path, 'kind': KIND,
            'obj': {'keystore': ks, 'password': password, 'name': name}}


def find_keystore(passwords, search_root):
    """在 search_root 下按文件名查找与密码表匹配的 keystore，返回 wallet dict 或 None。"""
    if not passwords:
        return None
    for dirpath, _, filenames in os.walk(search_root):
        for fn in filenames:
            if fn not in passwords:
                continue
            path = os.path.join(dirpath, fn)
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    ks = json.load(f)
            except (OSError, json.JSONDecodeError, UnicodeDecodeError):
                continue
            if common._is_keystore_obj(ks):
                return build_wallet(path, ks, passwords[fn], fn)
    return None


def detect(path, obj, root):
    """识别 Trust 钥匙串导出，并在同目录（递归）找到配套 keystore。"""
    if not is_keychain(obj):
        return None
    passwords = extract_passwords(obj)
    if not passwords:
        return None
    return find_keystore(passwords, root)


def display_name(wallet):
    return 'Trust Wallet'


def _extract_address(ks):
    """从 Trust keystore 的 activeAccounts 中取地址（优先 ETH coin=60）。"""
    accounts = ks.get('activeAccounts')
    if not isinstance(accounts, list):
        return None
    for a in accounts:
        if isinstance(a, dict) and a.get('coin') == 60 and a.get('address'):
            return a['address']
    for a in accounts:
        if isinstance(a, dict) and a.get('address'):
            return a['address']
    return None


def run_recover(obj):
    """Trust Wallet：密码来自钥匙串，直接解密 keystore（无需字典/爆破）。

    obj = {'keystore': <keystore dict>, 'password': <str>, 'name': <keystore 文件名>}
    解密结果通常即助记词明文（keystore 的 "type" 为 "mnemonic"）。
    """
    ks = obj.get('keystore')
    pwd = obj.get('password')
    if not ks or pwd is None:
        return None
    crypto = ks.get('crypto', ks)
    dk = common.derive_key(pwd, crypto['kdfparams'])
    ciphertext = bytes.fromhex(crypto['ciphertext'])
    if not common.mac_matches(dk, ciphertext, crypto['mac']):
        return None
    iv = bytes.fromhex(crypto['cipherparams']['iv'])
    pt = common.aes128_ctr_decrypt(ciphertext, dk[0:16], iv)
    result = {
        "password": pwd,
        "tried": 0,
        "elapsed": 0.0,
        "workers": 0,
        "plaintext_hex": pt.hex(),
    }
    try:
        text = pt.decode('utf-8')
        result["plaintext_utf8"] = text
    except UnicodeDecodeError:
        text = None
        result["plaintext_utf8"] = None
    if text:
        if ks.get('type') == 'mnemonic':
            result["mnemonic"] = text.strip()
        else:
            try:
                mnemonic = common._extract_mnemonic(json.loads(text))
                if mnemonic:
                    result["mnemonic"] = mnemonic
            except (json.JSONDecodeError, ValueError):
                pass
    address = _extract_address(ks)
    if address:
        result["address"] = address
    if obj.get('name'):
        result["name"] = obj['name']
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'])
