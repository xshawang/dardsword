# -*- coding: utf-8 -*-
"""qb —— 钱包恢复插件包。

每个钱包类型对应一个独立模块（插件），统一接口：

    KIND            插件标识，与结果条目的 kind 一致
    NAME            钱包显示名
    NEEDS_DICT      是否需要字典/爆破（False 表示明文提取）
    DETECT_BY_PATH  是否基于文件路径识别（先于 JSON 解析），如 TokenPocket
    detect(path, obj, root) -> wallet dict | None
                    识别单个文件；obj 为已解析的 JSON（路径型插件可为 None）
    display_name(wallet) -> str
    recover(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress)
                    -> result dict | None

主程序（recover_wallet.py）负责：接收压缩包 -> 临时目录解压 -> 扫描目录 ->
调用各插件 detect 收集钱包 -> 调用 recover 分发恢复 -> 收集全部完成后再统一返回。
"""

import json
import os

from . import common
from . import keystore_wallet
from . import metamask_wallet
from . import uniswap_wallet
from . import coin98_wallet
from . import trust_wallet
from . import bitpie_wallet
from . import tonkeeper_wallet
from . import tokenpocket_wallet
from . import okx_wallet

# 全部插件（仅用于按 kind 索引）
PLUGINS = [
    keystore_wallet,
    metamask_wallet,
    uniswap_wallet,
    coin98_wallet,
    trust_wallet,
    bitpie_wallet,
    tonkeeper_wallet,
    tokenpocket_wallet,
    okx_wallet,
]

_BY_KIND = {p.KIND: p for p in PLUGINS}


def get(kind):
    """按 kind 取插件模块，未注册返回 None。"""
    return _BY_KIND.get(kind)


def needs_dict(wallets):
    """任一钱包需要字典爆破则为 True。"""
    for w in wallets:
        p = _BY_KIND.get(w['kind'])
        if p is not None and p.NEEDS_DICT:
            return True
    return False


def display_name(wallet):
    """钱包显示名（交由对应插件处理）。"""
    p = _BY_KIND.get(wallet['kind'])
    if p is not None:
        return p.display_name(wallet)
    obj = wallet['obj']
    return obj.get('imTokenMeta', {}).get('name', obj.get('id', '?'))


def recover_one(wallet, stream_factory, workers, batch_size, skip, limit, progress, on_progress):
    """把钱包分发给对应插件恢复，返回结果 dict 或 None。"""
    p = _BY_KIND.get(wallet['kind']) or keystore_wallet
    return p.recover(wallet, stream_factory, workers, batch_size, skip, limit,
                     progress, on_progress)


def _load_json(path):
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None


def _is_json_candidate(fn):
    """与原脚本一致：仅尝试 .json / UTC-- / persist- 开头的文件。"""
    return fn.lower().endswith('.json') or fn.startswith('UTC--') or fn.startswith('persist-')


def find_all(root):
    """扫描 root，按原脚本顺序返回所有已识别的钱包列表。

    返回顺序：trust + bitpie + tonkeeper + tokenpocket + okx
              + preferred keystores + metamask + uniswap + coin98 + 其余 keystores
    """
    tokenpocket, tonkeeper, bitpie, okx = [], [], [], []
    coin98, uniswap, metamask, keystores = [], [], [], []
    trust_keychains = []

    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            path = os.path.join(dirpath, fn)
            # 1) 路径型插件（TokenPocket 冷钱包库 / OKX 明文钱包库，非 JSON）
            if tokenpocket_wallet.is_tokenpocket_db(path, fn):
                tokenpocket.append(tokenpocket_wallet.detect(path, None, root))
                continue
            if okx_wallet.is_okx_db(path, fn):
                okx.append(okx_wallet.detect(path, None, root))
                continue
            # 2) 仅解析可能的钱包文件
            if not _is_json_candidate(fn):
                continue
            obj = _load_json(path)
            if obj is None:
                continue
            # 一个钥匙串导出可能同时包含多个 App 的条目（例如 Trust + Bitpie），
            # 因此逐个插件尝试并全部收集，而不是首个命中就跳过。
            matched = False
            w = tonkeeper_wallet.detect(path, obj, root)
            if w:
                tonkeeper.append(w)
                matched = True
            w = bitpie_wallet.detect(path, obj, root)
            if w:
                bitpie.append(w)
                matched = True
            if trust_wallet.is_keychain(obj):
                # Trust：先收集钥匙串，最后统一与 keystore 文件名匹配
                trust_keychains.append(obj)
                matched = True
            w = coin98_wallet.detect(path, obj, root)
            if w:
                coin98.append(w)
                matched = True
            w = uniswap_wallet.detect(path, obj, root)
            if w:
                uniswap.append(w)
                matched = True
            w = metamask_wallet.detect(path, obj, root)
            if w:
                metamask.append(w)
                matched = True
            if not matched:
                w = keystore_wallet.detect(path, obj, root)
                if w:
                    keystores.append(w)

    # Trust Wallet：合并所有钥匙串密码表，按 keystore 文件名匹配
    trust_wallets, matched = [], set()
    if trust_keychains:
        passwords = {}
        for kc in trust_keychains:
            passwords.update(trust_wallet.extract_passwords(kc))
        for w in keystores:
            name = os.path.basename(w['path'])
            if name in passwords:
                matched.add(w['path'])
                trust_wallets.append(trust_wallet.build_wallet(
                    w['path'], w['obj'], passwords[name], name))
    rest = [w for w in keystores if w['path'] not in matched]

    return (trust_wallets +
            bitpie +
            tonkeeper +
            tokenpocket +
            okx +
            [w for w in rest if w.get('preferred')] +
            metamask + uniswap + coin98 +
            [w for w in rest if not w.get('preferred')])


def detect_path(path):
    """识别单个钱包文件（CLI -k <文件>），返回钱包 dict；无法识别抛 ValueError。"""
    fn = os.path.basename(path)
    root = os.path.dirname(os.path.abspath(path))
    if tokenpocket_wallet.is_tokenpocket_db(path, fn):
        return tokenpocket_wallet.detect(path, None, root)
    if okx_wallet.is_okx_db(path, fn):
        return okx_wallet.detect(path, None, root)
    obj = _load_json(path)
    if obj is None:
        raise ValueError("无法解析的钱包文件（非 JSON）: %s" % path)
    for p in (tonkeeper_wallet, bitpie_wallet, trust_wallet, coin98_wallet,
              uniswap_wallet, metamask_wallet, keystore_wallet):
        w = p.detect(path, obj, root)
        if w:
            return w
    raise ValueError("无法识别的钱包文件格式: %s" % path)
