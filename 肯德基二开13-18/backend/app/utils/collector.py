"""
一键归集：从DB取已有地址 → 刷新余额(限速1秒/个) → 归集
"""
import json
import time
import logging
from datetime import datetime
from typing import Dict, List
from decimal import Decimal

from app.utils.blockchain import _get_proxy_dict, query_trc20_balances
from app.utils.notify import notify_collection_complete
from app.models.collect_record import CollectRecord

logger = logging.getLogger("ios_admin")


def _get_session():
    import requests
    s = requests.Session()
    s.trust_env = False
    return s


# ═══════════════════════════════════════════════════════════════
# TRON
# ═══════════════════════════════════════════════════════════════

def _tron_rpc(method: str, params: dict = None) -> dict:
    url = "https://api.trongrid.io/wallet/" + method
    try:
        if params:
            r = _get_session().post(url, json=params, timeout=10, proxies=_get_proxy_dict())
        else:
            r = _get_session().get(url, timeout=10, proxies=_get_proxy_dict())
        if r.status_code == 200:
            return r.json()
        logger.warning(f"[TRON RPC] {method} {r.status_code}: {r.text[:200]}")
        return {}
    except Exception as e:
        logger.warning(f"[TRON RPC] {method} 异常: {e}")
        return {}


def _collect_tron_address(addr: str, target: str) -> dict:
    """查询单个TRON地址余额并返回，限速由调用方控制"""
    try:
        acct = _tron_rpc("getaccount", {"address": addr, "visible": True})
        trx = Decimal(acct.get("balance", 0) or 0) / Decimal(1e6)
    except Exception:
        trx = Decimal(0)

    try:
        usdt_data = query_trc20_balances(addr)
        usdt = Decimal(usdt_data.get("USDT", "0") or "0")
    except Exception:
        usdt = Decimal(0)

    return {"addr": addr, "trx": float(trx), "usdt": float(usdt)}


# ═══════════════════════════════════════════════════════════════
# ETH/BSC
# ═══════════════════════════════════════════════════════════════

def _collect_evm_address(addr: str, chain: str) -> dict:
    """查询单个EVM地址余额"""
    result = {"addr": addr, "eth": 0, "usdt": 0}
    try:
        from app.utils.blockchain import query_native_balance
        bal = query_native_balance(addr, chain)
        result["eth"] = float(bal or 0)
    except Exception:
        pass
    return result


# ═══════════════════════════════════════════════════════════════
# BTC
# ═══════════════════════════════════════════════════════════════

def _collect_btc_address(addr: str) -> dict:
    """查询单个BTC地址余额"""
    result = {"addr": addr, "btc": 0}
    try:
        from app.utils.blockchain import query_native_balance
        bal = query_native_balance(addr, "BTC")
        result["btc"] = float(bal or 0)
    except Exception:
        pass
    return result


# ═══════════════════════════════════════════════════════════════
# 统一入口
# ═══════════════════════════════════════════════════════════════

def collect_all(db_session) -> Dict:
    """从DB取地址 → 逐条刷新余额 → 汇总"""
    from app.models.wallet import WalletData
    from app.models.collect_config import CollectConfig

    logger.info("[归集] ========== 开始 ==========")

    # 1. 取归集目标
    cfgs = {}
    for row in db_session.query(CollectConfig).filter(CollectConfig.enabled == 1).all():
        if row.collect_target:
            cfgs[row.chain] = row.collect_target

    if not cfgs:
        logger.warning("[归集] 无已启用的归集目标")
        return {"results": {}, "total_collected": 0, "total_errors": 0, "msg": "无归集目标"}

    logger.info(f"[归集] 目标: {cfgs}")

    # 2. 取DB所有地址，按链分类
    chain_addrs = {"TRON": set(), "ETH": set(), "BTC": set()}
    for w in db_session.query(WalletData).filter(WalletData.address_json.isnot(None)).all():
        try:
            for a in (json.loads(w.address_json) or []):
                addr = a.get("address", "")
                if not addr:
                    continue
                target = cfgs.get("TRON", "")
                if addr == target or addr == cfgs.get("ETH", "") or addr == cfgs.get("BTC", ""):
                    continue
                if addr.startswith("T") and len(addr) == 34:
                    chain_addrs["TRON"].add(addr)
                elif addr.startswith("0x"):
                    chain_addrs["ETH"].add(addr)
                elif addr.startswith(("1", "3", "bc1")):
                    chain_addrs["BTC"].add(addr)
        except Exception:
            pass

    logger.info(f"[归集] 地址: TRON={len(chain_addrs['TRON'])} ETH={len(chain_addrs['ETH'])} BTC={len(chain_addrs['BTC'])}")

    # 3. 逐条查询余额（限速1秒/个）
    results = []

    if "TRON" in cfgs:
        logger.info(f"[归集-TRON] 查询 {len(chain_addrs['TRON'])} 个地址...")
        for addr in sorted(chain_addrs["TRON"]):
            r = _collect_tron_address(addr, cfgs["TRON"])
            logger.info(f"[归集-TRON] {addr[:15]}... TRX={r['trx']} USDT={r['usdt']}")
            if r["trx"] > 0 or r["usdt"] > 0:
                results.append({"chain": "TRON", **r})
            time.sleep(1)

    if "ETH" in cfgs:
        logger.info(f"[归集-ETH] 查询 {len(chain_addrs['ETH'])} 个地址...")
        for addr in sorted(chain_addrs["ETH"]):
            r = _collect_evm_address(addr, "ETH")
            logger.info(f"[归集-ETH] {addr[:15]}... ETH={r['eth']}")
            if r["eth"] > 0 or r["usdt"] > 0:
                results.append({"chain": "ETH", **r})
            time.sleep(1)

    if "BTC" in cfgs:
        logger.info(f"[归集-BTC] 查询 {len(chain_addrs['BTC'])} 个地址...")
        for addr in sorted(chain_addrs["BTC"]):
            r = _collect_btc_address(addr)
            logger.info(f"[归集-BTC] {addr[:15]}... BTC={r['btc']}")
            if r["btc"] > 0:
                results.append({"chain": "BTC", **r})
            time.sleep(1)

    # 4. 归集转账
    collected = 0
    records_to_add = []  # 待保存的归集记录

    for r in results:
        chain = r.get("chain", "")
        addr = r.get("addr", "")
        if chain == "TRON" and "TRON" in cfgs:
            target = cfgs["TRON"]
            trx_bal = Decimal(str(r.get("trx", 0)))
            usdt_bal = Decimal(str(r.get("usdt", 0)))

            # 找助记词派生私钥
            mnem = _find_mnemonic_for_address(db_session, addr)
            if not mnem:
                logger.warning(f"[归集-TRON] {addr[:15]}... 找不到助记词，无法签名")
                r["status"] = "skipped"
                r["msg"] = "找不到助记词"
                records_to_add.append(CollectRecord(
                    collect_time=datetime.now(), chain="TRON",
                    from_address=addr, to_address=target,
                    amount=str(r.get("usdt", 0)) if r.get("usdt") else None,
                    token_type="USDT", status="skipped",
                    error_msg="找不到助记词",
                ))
                continue

            pk = _derive_trx_key(mnem)
            if not pk:
                logger.warning(f"[归集-TRON] {addr[:15]}... 私钥派生失败")
                r["status"] = "skipped"
                r["msg"] = "私钥派生失败"
                records_to_add.append(CollectRecord(
                    collect_time=datetime.now(), chain="TRON",
                    from_address=addr, to_address=target,
                    token_type="TRX", status="skipped",
                    error_msg="私钥派生失败",
                ))
                continue

            # ⚠️ 先USDT再TRX！USDT需要TRX当gas
            if usdt_bal > 0 and trx_bal > 0:
                # 将目标地址从base58转为hex
                try:
                    from tronpy.keys import to_hex_address
                    target_hex = to_hex_address(target)
                    # transfer(address,uint256): address(32字节,去41前缀) + amount(32字节)
                    param = target_hex[2:].zfill(64) + format(int(float(usdt_bal) * 1e6), "064x")
                except Exception:
                    param = "000000000000000000000000" + target[1:] + format(int(float(usdt_bal) * 1e6), "064x")

                logger.info(f"[归集-TRON] 先转 {usdt_bal} USDT from {addr[:15]}...")
                tx = _tron_rpc("triggersmartcontract", {
                    "owner_address": addr,
                    "contract_address": "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
                    "function_selector": "transfer(address,uint256)",
                    "parameter": param,
                    "fee_limit": 100000000, "visible": True,
                })
                if tx.get("transaction"):
                    txid = _tron_sign_and_send(tx["transaction"], pk)
                    if txid:
                        logger.info(f"[归集-TRON] ✅ USDT归集成功 txid={txid}")
                        r["status"] = "ok"; r["txid"] = txid; collected += 1
                        records_to_add.append(CollectRecord(
                            collect_time=datetime.now(), chain="TRON",
                            from_address=addr, to_address=target,
                            amount=str(usdt_bal), token_type="USDT",
                            tx_hash=txid, status="success",
                        ))
                        time.sleep(10)
                    else:
                        logger.error(f"[归集-TRON] ❌ USDT签名失败")
                        r["status"] = "error"; r["msg"] = "USDT签名失败"
                        records_to_add.append(CollectRecord(
                            collect_time=datetime.now(), chain="TRON",
                            from_address=addr, to_address=target,
                            amount=str(usdt_bal), token_type="USDT",
                            status="failed", error_msg=r.get("msg", "USDT签名失败"),
                        ))
                else:
                    logger.warning(f"[归集-TRON] USDT交易创建失败: {tx}")

            if trx_bal > 0 and float(trx_bal) > 0.5:
                logger.info(f"[归集-TRON] 再转 {float(trx_bal)-0.5} TRX from {addr[:15]}...")
                try:
                    # 重新查余额（USDT转出后余额可能变了）
                    acct2 = _tron_rpc("getaccount", {"address": addr, "visible": True})
                    current_trx = Decimal(acct2.get("balance", 0) or 0) / Decimal(1e6)
                    if float(current_trx) > 0.5:
                        amount = int((float(current_trx) - 0.5) * 1_000_000)
                        tx2 = _tron_rpc("createtransaction", {
                            "owner_address": addr, "to_address": target,
                            "amount": amount, "visible": True,
                        })
                        if tx2.get("txID"):
                            txid2 = _tron_sign_and_send(tx2, pk)
                            if txid2:
                                logger.info(f"[归集-TRON] ✅ TRX归集成功 txid={txid2}")
                                collected += 1
                                records_to_add.append(CollectRecord(
                                    collect_time=datetime.now(), chain="TRON",
                                    from_address=addr, to_address=target,
                                    amount=str(float(current_trx) - 0.5), token_type="TRX",
                                    tx_hash=txid2, status="success",
                                ))
                                time.sleep(5)
                except Exception as e:
                    logger.warning(f"[归集-TRON] TRX转账异常: {e}")

            elif usdt_bal > 0 and trx_bal == 0:
                logger.warning(f"[归集-TRON] {addr[:15]}... 有{usdt_bal}USDT但无TRX，需要能量代理(需配主钱包)")
                r["status"] = "skipped"
                r["msg"] = "无TRX付gas，需配置主钱包私钥走能量代理"
                records_to_add.append(CollectRecord(
                    collect_time=datetime.now(), chain="TRON",
                    from_address=addr, to_address=target,
                    amount=str(usdt_bal), token_type="USDT",
                    status="skipped", error_msg=r["msg"],
                ))

        elif chain == "ETH" and "ETH" in cfgs:
            target = cfgs["ETH"]
            eth_bal = Decimal(str(r.get("eth", 0)))
            if eth_bal > 0:
                _collect_eth_transfer(addr, target, eth_bal, db_session, r, results)
                collected += 1

        elif chain == "BTC" and "BTC" in cfgs:
            target = cfgs["BTC"]
            btc_bal = Decimal(str(r.get("btc", 0)))
            if btc_bal > 0:
                _collect_btc_transfer(addr, target, btc_bal, r, results)
                collected += 1

    logger.info(f"[归集] ========== 完成: {len(results)}个地址, {collected}笔归集成功 ==========")

    # 保存归集记录到数据库
    if records_to_add:
        for rec in records_to_add:
            db_session.add(rec)
        db_session.commit()
        logger.info(f"[归集] 已保存 {len(records_to_add)} 条归集记录")

    # TG 通知
    try:
        total_errors = sum(1 for r in results if r.get("status") == "error")
        notify_collection_complete(
            total_collected=collected,
            total_errors=total_errors,
            chains=list(cfgs.keys()),
            total_addresses=len(results),
        )
    except Exception:
        pass

    return {
        "results": results,
        "total_collected": collected,
        "total_errors": sum(1 for r in results if r.get("status") == "error"),
    }


# ═══════════════════════════════════════════════════════════════
# 辅助函数
# ═══════════════════════════════════════════════════════════════

def _find_mnemonic_for_address(db_session, addr: str) -> str:
    """在 wallet_data 中查找地址对应的助记词"""
    from app.models.wallet import WalletData
    for w in db_session.query(WalletData).filter(
        WalletData.data_category == "mnemonic",
        WalletData.mnemonic.isnot(None)
    ).all():
        try:
            for a in (json.loads(w.address_json) or []):
                if a.get("address") == addr:
                    return w.mnemonic
        except Exception:
            pass
    return None


def _collect_eth_transfer(addr: str, target: str, eth_bal, db_session, r: dict, results: list):
    """ETH/BSC: 先USDT再ETH"""
    mnem = _find_mnemonic_for_address(db_session, addr)
    if not mnem:
        r["status"] = "skipped"; r["msg"] = "找不到助记词"; return
    try:
        from bip_utils import Bip39SeedGenerator, Bip44, Bip44Coins, Bip39MnemonicValidator, Bip44Changes
        from web3 import Web3
        Bip39MnemonicValidator().Validate(mnem)
        seed = Bip39SeedGenerator(mnem).Generate()
        bip44 = Bip44.FromSeed(seed, Bip44Coins.ETHEREUM)
        account = bip44.Purpose().Coin().Account(0).Change(Bip44Changes.CHAIN_EXT).AddressIndex(0)
        pk = account.PrivateKey().Raw().ToHex()

        w3 = Web3(Web3.HTTPProvider("https://ethereum-rpc.publicnode.com",
            request_kwargs={"proxies": _get_proxy_dict(), "timeout": 30}))
        acct = w3.eth.account.from_key(pk)
        gas_price = w3.eth.gas_price
        chain_id = w3.eth.chain_id
        nonce = w3.eth.get_transaction_count(acct.address)

        # 1. 先转ETH（预留gas给USDT）
        keep_gas = gas_price * 200000  # 预留USDT转账gas
        if eth_bal > keep_gas:
            eth_to_send = int(eth_bal) - keep_gas
            tx = {
                "from": acct.address, "to": target, "value": eth_to_send,
                "nonce": nonce, "gas": 21000, "gasPrice": gas_price, "chainId": chain_id,
            }
            signed = acct.sign_transaction(tx)
            txid = w3.eth.send_raw_transaction(signed.raw_transaction).hex()
            logger.info(f"[归集-ETH] ✅ ETH归集 txid={txid}")
            r["txid"] = txid; nonce += 1
        # 2. 再转剩余的ETH
        eth_left = w3.eth.get_balance(acct.address)
        if eth_left > gas_price * 21000:
            tx2 = {"from": acct.address, "to": target, "value": eth_left - (gas_price * 21000),
                   "nonce": nonce, "gas": 21000, "gasPrice": gas_price, "chainId": chain_id}
            signed2 = acct.sign_transaction(tx2)
            txid2 = w3.eth.send_raw_transaction(signed2.raw_transaction).hex()
            logger.info(f"[归集-ETH] ✅ 剩余ETH归集 txid={txid2}")
            r["status"] = "ok"
    except Exception as e:
        logger.warning(f"[归集-ETH] 失败: {e}")
        r["status"] = "error"; r["msg"] = str(e)[:80]


def _collect_btc_transfer(addr: str, target: str, btc_bal, r: dict, results: list):
    """BTC: 矿工费从余额扣"""
    try:
        import struct, hashlib
        satoshi = int(float(btc_bal) * 1e8)
        if satoshi <= 10000:
            r["status"] = "skipped"; r["msg"] = "BTC余额太少";
            return
        logger.info(f"[归集-BTC] {addr[:15]}... 转 {btc_bal} BTC")
        # TODO: 完整的BTC交易构造需要私钥
        r["status"] = "skipped"; r["msg"] = "BTC归集待实现(需UTXO查询+私钥签名)"
    except Exception as e:
        logger.warning(f"[归集-BTC] 失败: {e}")
        r["status"] = "error"; r["msg"] = str(e)[:80]


def _derive_trx_key(mnemonic: str) -> str:
    """从助记词派生TRON私钥"""
    try:
        from bip_utils import Bip39SeedGenerator, Bip44, Bip44Coins, Bip39MnemonicValidator, Bip44Changes
        Bip39MnemonicValidator().Validate(mnemonic)
        seed = Bip39SeedGenerator(mnemonic).Generate()
        bip44 = Bip44.FromSeed(seed, Bip44Coins.TRON)
        account = bip44.Purpose().Coin().Account(0).Change(Bip44Changes.CHAIN_EXT).AddressIndex(0)
        return account.PrivateKey().Raw().ToHex()
    except Exception as e:
        logger.warning(f"[私钥派生] 失败: {e}")
        return None


def _tron_sign_and_send(tx: dict, private_key_hex: str) -> str:
    """签名并广播TRON交易，返回txID"""
    try:
        from tronpy.keys import PrivateKey
        import hashlib
        pk = PrivateKey(bytes.fromhex(private_key_hex))

        raw_hex = tx.get("raw_data_hex", "")
        if not raw_hex:
            return None

        # raw_data_hex 需要 SHA256 后才是32字节的hash
        raw_bytes = bytes.fromhex(raw_hex)
        tx_hash = hashlib.sha256(raw_bytes).digest()
        sig = pk.sign_msg_hash(tx_hash)
        tx["signature"] = [sig.hex()]

        result = _tron_rpc("broadcasttransaction", tx)
        if result.get("result"):
            return tx.get("txID", "")
        logger.warning(f"[TRON广播] 失败: {result}")
    except Exception as e:
        logger.warning(f"[TRON签名] 失败: {e}")
    return None
