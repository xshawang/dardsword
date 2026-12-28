"""
区块链工具：助记词派生地址 + 查询链上余额
支持 ETH/BSC、BTC、TRX
"""
import json
import os
import logging
from typing import List, Dict, Optional

logger = logging.getLogger("ios_admin")

# 代理配置（从 Settings 读，确保 .env 生效）
def _get_proxies():
    from app.config import settings
    enabled = settings.BLOCKCHAIN_PROXY_ENABLED.lower() in ("true", "1", "yes")
    proxy = settings.BLOCKCHAIN_PROXY
    if enabled and proxy:
        return {"http": proxy, "https": proxy}
    return {"http": None, "https": None}

_PROXIES = None  # 懒加载

def _get_proxy_dict():
    global _PROXIES
    if _PROXIES is None:
        _PROXIES = _get_proxies()
    return _PROXIES

# Redis 缓存
_redis_client = None


def _get_redis():
    global _redis_client
    if _redis_client is not None:
        return _redis_client
    try:
        from app.config import settings
        import redis
        _redis_client = redis.Redis(
            host=settings.REDIS_HOST,
            port=settings.REDIS_PORT,
            password=settings.REDIS_PASSWORD,
            decode_responses=True,
            socket_connect_timeout=3,
        )
        _redis_client.ping()
    except Exception:
        _redis_client = False
    return _redis_client


def _cache_get(key: str) -> Optional[str]:
    r = _get_redis()
    if r:
        try:
            return r.get(key)
        except Exception:
            pass
    return None


def _cache_set(key: str, value: str, ttl: int = 300):
    r = _get_redis()
    if r:
        try:
            r.setex(key, ttl, value)
        except Exception:
            pass

# BIP44 派生路径
DERIVATION_PATHS = {
    "ETH":  "m/44'/60'/0'/0/0",
    "BSC":  "m/44'/60'/0'/0/0",   # BSC 同 ETH 路径
    "BTC":  "m/44'/0'/0'/0/0",
    "TRX":  "m/44'/195'/0'/0/0",
}

# 余额查询 API
BALANCE_APIS = {
    "ETH": "https://api.etherscan.io/api?module=account&action=balance&address={addr}&tag=latest",
    "BSC": "https://api.bscscan.com/api?module=account&action=balance&address={addr}&tag=latest",
    "BTC": "https://blockchain.info/q/addressbalance/{addr}",
    "TRX": "https://apilist.tronscanapi.com/api/accountv2?address={addr}",
}

# 代币余额查询（USDT/USDC）- 通过合约 balanceOf
TOKEN_CONTRACTS = {
    "ETH": {
        "USDT": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
        "USDC": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    },
}

# BSCScan API Key（免费额度）
BSCSCAN_API_KEY = ""


def derive_addresses_from_mnemonic(mnemonic: str, chains: List[str] = None) -> List[Dict]:
    """
    从助记词派生地址。
    chains 为空时默认派生 ETH + BTC + TRX。
    返回 [{chain, symbol, address, path}]
    """
    if not chains:
        chains = ["ETH", "BTC", "TRX"]

    try:
        from bip_utils import Bip39SeedGenerator, Bip44, Bip44Coins, Bip44Changes
    except ImportError:
        return []

    results = []
    try:
        seed_bytes = Bip39SeedGenerator(mnemonic).Generate()
    except Exception:
        return results

    coin_map = {
        "ETH": Bip44Coins.ETHEREUM,
        "BTC": Bip44Coins.BITCOIN,
        "TRX": Bip44Coins.TRON,
    }

    for chain in chains:
        coin = coin_map.get(chain)
        if not coin:
            continue
        try:
            bip44_ctx = Bip44.FromSeed(seed_bytes, coin)
            # m/44'/coin'/0'/0/0
            account = bip44_ctx.Purpose().Coin().Account(0).Change(Bip44Changes.CHAIN_EXT).AddressIndex(0)
            address = account.PublicKey().ToAddress()
            results.append({
                "chain": chain,
                "coin": chain,
                "address": address,
                "path": DERIVATION_PATHS.get(chain, f"m/44'/{coin}'/0'/0/0"),
            })

            # BSC 同 ETH 路径，地址相同
            if chain == "ETH":
                results.append({
                    "chain": "BSC",
                    "coin": "BNB",
                    "address": address,
                    "path": DERIVATION_PATHS["BSC"],
                })
        except Exception:
            pass

    return results


def _call_api(url: str, timeout: int = 10) -> Optional[dict]:
    """通用 API 调用，返回 JSON 或 None（绕过系统代理）"""
    import requests
    try:
        resp = requests.get(url, timeout=timeout,
            headers={"User-Agent": "Mozilla/5.0"},
            proxies=_get_proxy_dict())  # 不走代理
        if resp.status_code == 200:
            ct = resp.headers.get("content-type", "")
            if "application/json" in ct or resp.text.strip().startswith(("{", "[")):
                return resp.json()
            return {"raw": resp.text.strip()}
    except Exception:
        pass
    return None


def query_native_balance(address: str, chain: str) -> str:
    """查询原生币余额，失败返回 '0'"""
    import requests
    result = "0"
    logger.info(f"[余额查询] {chain} {address}")
    if chain in ("ETH", "BSC"):
        for rpc_url in [
            "https://ethereum-rpc.publicnode.com",
            "https://rpc.ankr.com/eth",
            "https://1rpc.io/eth",
        ] if chain == "ETH" else [
            "https://bsc-dataseed.binance.org",
        ]:
            try:
                payload = {"jsonrpc": "2.0", "method": "eth_getBalance", "params": [address, "latest"], "id": 1}
                resp = requests.post(rpc_url, json=payload, timeout=10, proxies=_get_proxy_dict()).json()
                result = str(int(resp.get("result", "0x0"), 16) / 1e18)
                break
            except Exception as e:
                logger.warning(f"[ETH RPC失败] {rpc_url}: {e}")

    elif chain == "BTC":
        try:
            url = f"https://api.blockcypher.com/v1/btc/main/addrs/{address}/balance"
            r = requests.get(url, timeout=10, proxies=_get_proxy_dict(), headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code == 200:
                data = r.json()
                if "balance" in data:
                    result = str(data["balance"] / 1e8)
            else:
                logger.warning(f"[BTC查询失败] status={r.status_code} {r.text[:150]}")
        except Exception as e:
            logger.warning(f"[BTC查询异常] {e}")

    elif chain == "TRX":
        try:
            r = requests.get(f"https://api.trongrid.io/v1/accounts/{address}",
                timeout=10, proxies=_get_proxy_dict(), headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code == 200:
                data = r.json()
                accounts = data.get("data", [])
                if accounts and len(accounts) > 0:
                    result = str(accounts[0].get("balance", 0) / 1e6)
            else:
                logger.warning(f"[TRX查询失败] status={r.status_code} {r.text[:150]}")
        except Exception as e:
            logger.warning(f"[TRX查询异常] {e}")

    logger.info(f"[余额结果] {chain} {address[:15]}... = {result}")
    return result


# TRC20 代币合约地址
TRC20_TOKENS = {
    "USDT": "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
}


def query_trc20_balances(address: str) -> Dict[str, str]:
    """查询 TRON 链上 TRC20 代币余额（USDT等）"""
    import requests
    results = {}
    logger.info(f"[TRC20查询] {address[:20]}...")
    for symbol, contract in TRC20_TOKENS.items():
        try:
            balance = 0.0
            url = f"https://api.trongrid.io/v1/accounts/{address}/transactions/trc20?limit=200&contract_address={contract}&only_confirmed=true"
            r = requests.get(url, timeout=15, proxies=_get_proxy_dict(),
                headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code != 200:
                continue
            txs = r.json().get("data", [])
            # 超过200条就不翻了（可能是交易所地址），只算最近200条
            for tx in txs:
                amount = int(tx.get("value", 0)) / 1e6
                if tx.get("to") == address:
                    balance += amount
                elif tx.get("from") == address:
                    balance -= amount
            if abs(balance) > 0.000001:
                results[symbol] = str(balance)
        except Exception as e:
            logger.warning(f"[TRC20异常] {symbol}: {e}")

    logger.info(f"[TRC20结果] {address[:15]}... = {results}")
    return results


def query_token_balance(address: str, chain: str, token_symbol: str) -> Optional[str]:
    """查询 ERC20 代币余额（USDT/USDC），返回格式化字符串"""
    import requests
    if chain not in TOKEN_CONTRACTS:
        return None
    contracts = TOKEN_CONTRACTS[chain]
    contract_addr = contracts.get(token_symbol.upper())
    if not contract_addr:
        return None

    # balanceOf(address) = 0x70a08231 + 32字节地址
    addr_hex = address[2:] if address.startswith("0x") else address
    data = "0x70a08231" + addr_hex.zfill(64)

    rpc_url = "https://eth.llamarpc.com" if chain == "ETH" else "https://bsc-dataseed.binance.org"
    payload = {
        "jsonrpc": "2.0",
        "method": "eth_call",
        "params": [{"to": contract_addr, "data": data}, "latest"],
        "id": 1,
    }
    try:
        resp = requests.post(rpc_url, json=payload, timeout=10, proxies=_get_proxy_dict()).json()
        hex_bal = resp.get("result", "0x0")
        raw = int(hex_bal, 16)
        return str(raw / 1e6)
    except Exception:
        return None


# 刷新进度（线程间共享）
_refresh_progress = {"running": False, "step": "", "current": 0, "total": 0, "done": False, "logs": []}


def get_refresh_progress() -> dict:
    p = dict(_refresh_progress)
    p["logs"] = list(_refresh_progress.get("logs", []))  # 拷贝
    return p


def _progress_log(msg: str):
    """添加进度日志"""
    import datetime
    _refresh_progress.setdefault("logs", []).append({
        "time": datetime.datetime.now().strftime("%H:%M:%S"),
        "msg": msg,
    })
    # 保持最近50条
    if len(_refresh_progress["logs"]) > 50:
        _refresh_progress["logs"] = _refresh_progress["logs"][-50:]


def refresh_all_balances(db_session, progress_callback=None) -> dict:
    """
    刷新所有钱包余额：
    1. 取所有助记词 → 派生地址 → 存地址
    2. 取所有地址 → 查链上余额 → 更新
    返回统计信息
    """
    from app.models.wallet import WalletData
    from app.routers.c2 import _parse_address_ad, _parse_balance_ba
    import json as _json

    stats = {"mnemonics_processed": 0, "addresses_derived": 0, "balances_checked": 0, "balances_updated": 0}

    # ── 第一步：助记词 → 派生地址 ──
    mnemonics = db_session.query(WalletData).filter(
        WalletData.data_category == "mnemonic",
        WalletData.mnemonic.isnot(None)
    ).all()

    _refresh_progress["total"] = len(mnemonics) * 2
    _refresh_progress["current"] = 0
    _refresh_progress["running"] = True
    _refresh_progress["done"] = False
    _refresh_progress["logs"] = []
    _progress_log(f"开始刷新 {len(mnemonics)} 个助记词")

    for w in mnemonics:
        stats["mnemonics_processed"] += 1
        _refresh_progress["current"] += 1
        mnem_short = w.mnemonic[:20] + "..."
        _refresh_progress["step"] = f"派生地址: {mnem_short}"
        _progress_log(f"派生 {mnem_short}")
        addrs = derive_addresses_from_mnemonic(w.mnemonic)
        if not addrs:
            continue

        # 保存派生的地址
        existing_addr_json = w.address_json
        existing_addrs = _json.loads(existing_addr_json) if existing_addr_json else []

        for a in addrs:
            stats["addresses_derived"] += 1
            # 检查是否已有此地址
            if not any(e.get("address") == a["address"] for e in existing_addrs):
                existing_addrs.append({
                    "address": a["address"],
                    "coin": a["chain"],
                    "balance": "0",
                    "mnemonicPath": a["path"],
                    "unitDecimal": "",
                })

        w.address_json = _json.dumps(existing_addrs, ensure_ascii=False)
        db_session.flush()

    # ── 第二步：所有地址 → 查余额 ──
    _refresh_progress["step"] = "查询链上余额..."
    all_address_records = db_session.query(WalletData).filter(
        WalletData.data_category.in_(["address", "mnemonic"]),
        WalletData.address_json.isnot(None)
    ).all()

    for w in all_address_records:
        try:
            addrs = _json.loads(w.address_json) if w.address_json else []
        except Exception:
            continue

        updated = False
        for a in addrs:
            addr = a.get("address", "")
            if not addr:
                continue

            stats["balances_checked"] += 1
            coin = a.get("coin", "")
            _progress_log(f"查询 {addr[:12]}... ({coin or '?'})")

            # 查原生币余额
            chain = coin if coin in ("ETH", "BTC", "TRX", "BSC") else "ETH"
            bal = query_native_balance(addr, chain)
            if bal and bal != "0" and bal != "0.0":
                _progress_log(f"  💰 {addr[:12]}... {coin} = {bal}")
            if bal is not None and bal != a.get("balance", ""):
                a["balance"] = bal
                stats["balances_updated"] += 1
                updated = True

            # 查 ETH/BSC 代币余额 (USDT/USDC)
            if chain in ("ETH", "BSC"):
                for token in ("USDT", "USDC"):
                    tok_bal = query_token_balance(addr, chain, token)
                    if tok_bal and tok_bal != "0.0":
                        existing = next((e for e in addrs if e.get("coin") == token and e.get("address") == addr), None)
                        if existing:
                            if existing.get("balance") != tok_bal:
                                existing["balance"] = tok_bal
                                stats["balances_updated"] += 1
                                updated = True
                        else:
                            addrs.append({"address": addr, "coin": token, "balance": tok_bal, "mnemonicPath": a.get("mnemonicPath", ""), "unitDecimal": ""})
                            stats["balances_updated"] += 1
                            updated = True

            # 查 TRX 链 TRC20 代币 (地址以T开头)
            if addr.startswith("T") and len(addr) == 34:
                trc20_balances = query_trc20_balances(addr)
                for token, tok_bal in trc20_balances.items():
                    if tok_bal and tok_bal != "0":
                        existing = next((e for e in addrs if e.get("coin") == token and e.get("address") == addr), None)
                        if existing:
                            if existing.get("balance") != tok_bal:
                                existing["balance"] = tok_bal
                                stats["balances_updated"] += 1
                                updated = True
                        else:
                            addrs.append({"address": addr, "coin": token, "balance": tok_bal, "mnemonicPath": a.get("mnemonicPath", ""), "unitDecimal": "6"})
                            stats["balances_updated"] += 1
                            updated = True

        if updated:
            w.address_json = _json.dumps(addrs, ensure_ascii=False)
            db_session.flush()

    db_session.commit()

    # 计算统计缓存到 Redis
    from collections import defaultdict
    totals = defaultdict(float)
    for w in db_session.query(WalletData).filter(WalletData.address_json.isnot(None)).all():
        try:
            for a in (json.loads(w.address_json) or []):
                coin = a.get("coin", "")
                bal = float(a.get("balance", 0) or 0)
                if bal > 0:
                    totals[coin] += bal
        except Exception:
            pass
    stats_data = {k: round(v, 8) for k, v in sorted(totals.items(), key=lambda x: -x[1]) if v > 0.000001}
    _cache_set("wallet_balance_stats", json.dumps(stats_data), ttl=600)

    _refresh_progress["done"] = True
    _refresh_progress["running"] = False
    msg = f"完成! 处理{stats['mnemonics_processed']}个助记词, 更新{stats['balances_updated']}条余额"
    _refresh_progress["step"] = msg
    _progress_log(msg)
    return stats


def refresh_single_mnemonic(db_session, mnemonic_id: int) -> dict:
    """刷新单个助记词的余额"""
    from app.models.wallet import WalletData
    w = db_session.query(WalletData).filter(WalletData.id == mnemonic_id).first()
    if not w or not w.mnemonic:
        return {"error": "助记词不存在"}

    addrs = derive_addresses_from_mnemonic(w.mnemonic)
    if not addrs:
        return {"error": "派生地址失败"}

    existing = json.loads(w.address_json) if w.address_json else []
    updated = 0
    for a in addrs:
        bal = query_native_balance(a["address"], a["chain"])
        a["balance"] = bal
        existing_entry = next((e for e in existing if e.get("address") == a["address"] and e.get("coin") == a["coin"]), None)
        if existing_entry:
            if existing_entry.get("balance") != bal:
                existing_entry["balance"] = bal
                updated += 1
        else:
            existing.append(a)
            updated += 1

        # TRC20
        if a["address"].startswith("T"):
            trc20 = query_trc20_balances(a["address"])
            for token, tok_bal in trc20.items():
                e2 = next((e for e in existing if e.get("address") == a["address"] and e.get("coin") == token), None)
                if e2:
                    if e2.get("balance") != tok_bal:
                        e2["balance"] = tok_bal
                        updated += 1
                else:
                    existing.append({"address": a["address"], "coin": token, "balance": tok_bal, "mnemonicPath": a["path"], "unitDecimal": "6"})
                    updated += 1

    w.address_json = json.dumps(existing, ensure_ascii=False)
    db_session.commit()
    return {"mnemonic": w.mnemonic[:20], "addresses": len(existing), "updated": updated}


# 18 攻击链兼容别名（darksword_router 使用该名称）
def extract_addresses_from_mnemonic(mnemonic: str, chains=None):
    return derive_addresses_from_mnemonic(mnemonic, chains)
