# -*- coding: utf-8 -*-
"""qb.uniswap_wallet —— Uniswap 移动端 (com.uniswap.mobile) 钥匙串恢复插件。

文件特征：iOS 钥匙串导出（JSON 数组，acct 以 com.uniswap.mobile. 开头）。
恢复方式：v_Data 为 base64 明文（mnemonic / privateKey），直接提取，无需字典。
"""

import base64
import json

from . import common

KIND = 'uniswap'
NAME = 'Uniswap'
NEEDS_DICT = False


def is_keychain(obj):
    """是否为 com.uniswap.mobile 的钥匙串导出（数组，含该 App 的 acct/agrp）。"""
    if not isinstance(obj, list) or not obj:
        return False
    for e in obj:
        if not isinstance(e, dict):
            continue
        acct = e.get('acct') or ''
        agrp = e.get('agrp') or ''
        if acct.startswith('com.uniswap.mobile.') or 'com.uniswap.mobile' in agrp:
            return True
    return False


def extract_data(obj):
    """从 com.uniswap.mobile 钥匙串导出中提取 mnemonic / privateKey / address。"""
    mnemonic = None
    private_key = None
    address = None
    for e in obj:
        if not isinstance(e, dict):
            continue
        acct = e.get('acct') or ''
        if not acct.startswith('com.uniswap.mobile.'):
            continue
        v = e.get('v_Data')
        if not v:
            continue
        decoded = common.b64decode_text(v)
        if acct.startswith('com.uniswap.mobile.mnemonic.'):
            mnemonic = decoded
            address = acct[len('com.uniswap.mobile.mnemonic.'):]
        elif acct.startswith('com.uniswap.mobile.privateKey.'):
            private_key = decoded
            if address is None:
                address = acct[len('com.uniswap.mobile.privateKey.'):]
    return {'address': address, 'mnemonic': mnemonic, 'private_key': private_key}


def detect(path, obj, root):
    """识别单个文件是否为 Uniswap 钥匙串导出。"""
    if is_keychain(obj):
        return {'path': path, 'kind': KIND, 'obj': obj}
    return None


def display_name(wallet):
    return 'Uniswap'


def run_recover(obj):
    """Uniswap 移动端：直接明文提取（无需字典/爆破）。返回结果 dict 或 None。"""
    data = extract_data(obj)
    if not data.get('mnemonic') and not data.get('private_key'):
        return None
    result = {
        "password": None,       # 明文存储，无需密码
        "tried": 0,
        "elapsed": 0.0,
        "workers": 0,
        "plaintext_hex": "",
        "plaintext_utf8": json.dumps(data, ensure_ascii=False, indent=2),
    }
    if data.get('mnemonic'):
        result["mnemonic"] = data['mnemonic']
    if data.get('address'):
        result["address"] = data['address']
    if data.get('private_key'):
        result["private_key"] = data['private_key']
    return result


def recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    return run_recover(wallet['obj'])
