# -*- coding: utf-8 -*-
"""qb.coin98_wallet —— Coin98 移动端 (coin98.crypto.finance.insights) 钥匙串恢复插件。

文件特征：iOS 钥匙串导出（含 agrp 含 coin98 或 acct=WALLET_SECURE_BACKUP 的条目）。
恢复方式：v_Data 为 base64 的 JSON（WALLET_SECURE_BACKUP，明文
mnemonic/privateKey/address/chain），直接提取，无需字典。
"""

import json

from . import common

KIND = 'coin98'
NAME = 'Coin98'
NEEDS_DICT = False


def is_keychain(obj):
    """是否为 Coin98 的钥匙串导出（含 WALLET_SECURE_BACKUP 条目，或 agrp 含 coin98）。"""
    for e in common._keychain_entries(obj):
        agrp = (e.get('agrp') or '').lower()
        acct = e.get('acct') or ''
        if 'coin98' in agrp or 'WALLET_SECURE_BACKUP' in acct:
            return True
    return False


def extract_data(obj):
    """从 Coin98 钥匙串导出中提取 WALLET_SECURE_BACKUP 的钱包列表。"""
    wallets = []
    for e in common._keychain_entries(obj):
        acct = e.get('acct') or ''
        svce = e.get('svce') or ''
        if 'WALLET_SECURE_BACKUP' not in acct and svce != 'rn-secure-storage':
            continue
        v = common._entry_secret(e)
        if not v:
            continue
        try:
            decoded = common.b64decode_text(v)
            data = json.loads(decoded)
        except Exception:
            continue
        if isinstance(data, list):
            wallets.extend(x for x in data if isinstance(x, dict))
        elif isinstance(data, dict):
            wallets.append(data)
    return wallets


def detect(path, obj, root):
    """识别单个文件是否为 Coin98 钥匙串导出。"""
    if is_keychain(obj):
        return {'path': path, 'kind': KIND, 'obj': obj}
    return None


def display_name(wallet):
    return 'Coin98'


def run_recover(obj):
    """Coin98 移动端：直接明文提取 WALLET_SECURE_BACKUP（无需爆破）。"""
    wallets = extract_data(obj)
    if not wallets:
        return None
    primary = next((w for w in wallets if w.get('isActive')), wallets[0])
    result = {
        "password": None,       # 明文存储，无需密码
        "tried": 0,
        "elapsed": 0.0,
        "workers": 0,
        "plaintext_hex": "",
        "plaintext_utf8": json.dumps(wallets, ensure_ascii=False, indent=2),
    }
    if primary.get('mnemonic'):
        result["mnemonic"] = primary['mnemonic']
    if primary.get('address'):
        result["address"] = primary['address']
    if primary.get('privateKey'):
        result["private_key"] = primary['privateKey']
    if primary.get('chain'):
        result["chain"] = primary['chain']
    if primary.get('name'):
        result["name"] = primary['name']
    if len(wallets) > 1:
        result["wallet_count"] = len(wallets)
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'])
