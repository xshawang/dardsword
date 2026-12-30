#!/usr/bin/env python3
"""
Derive multi-account / multi-chain wallet addresses + native balances (iOS18 war_decrypt).

Input JSON on stdin:
  { "secrets": [...], "max_accounts": 10, "empty_stop": 3, "rpc": {...} }

Output JSON on stdout:
  { "ok": true, "wallets": [ { "secret_id", "wallet_name", "group_key", "chain", "symbol",
      "address", "balance", "account_index", "path", "secret_id" }, ... ],
    "derived_secret_ids": [1,2,...] }

Requires: pip install eth-account mnemonic tronpy solders base58
"""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import sys
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Callable

DEFAULT_BALANCE_WORKERS = 10

try:
    from eth_account import Account

    Account.enable_unaudited_hdwallet_features()
except ImportError:
    Account = None  # type: ignore

try:
    from tronpy.keys import PrivateKey as TronPrivateKey
except ImportError:
    TronPrivateKey = None  # type: ignore

try:
    from solders.keypair import Keypair
    from mnemonic import Mnemonic
except ImportError:
    Keypair = None  # type: ignore
    Mnemonic = None  # type: ignore


# wallet_name (war_decrypt key) -> chains to scan
# account index N -> m/44'/coin'/N'/0/0  (SOL uses sol_path)
WALLET_PROFILES: dict[str, list[dict[str, Any]]] = {
    "metamask": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
    ],
    "trustwallet": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
        {"chain": "TRX", "coin": 195, "path": "m/44'/195'/{}'/0/0"},
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0'", "sol": True},
    ],
    "imtoken": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
        {"chain": "TRX", "coin": 195, "path": "m/44'/195'/{}'/0/0"},
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0/0", "sol": True},
    ],
    "tronlink": [
        {"chain": "TRX", "coin": 195, "path": "m/44'/195'/{}'/0/0"},
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
    ],
    "phantom": [
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0'", "sol": True},
    ],
    "coin98": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
        {"chain": "TRX", "coin": 195, "path": "m/44'/195'/{}'/0/0"},
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0/0", "sol": True},
    ],
    "exodus": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
        {"chain": "TRX", "coin": 195, "path": "m/44'/195'/{}'/0/0"},
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0/0", "sol": True},
    ],
    "bitget": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
    ],
    "uniswap": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
    ],
    "bitpie": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0'", "sol": True},
    ],
    "solflare": [
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0'", "sol": True},
    ],
    "okx": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
        {"chain": "TRX", "coin": 195, "path": "m/44'/195'/{}'/0/0"},
        {"chain": "SOL", "coin": 501, "path": "m/44'/501'/{}'/0/0", "sol": True},
    ],
    "coinbase_wallet": [
        {"chain": "EVM", "coin": 60, "path": "m/44'/60'/{}'/0/0", "evm": True},
    ],
}

DEFAULT_EVM_RPCS = [
    {"network": "ETH", "symbol": "ETH", "url": "https://ethereum.publicnode.com"},
    {"network": "BSC", "symbol": "BNB", "url": "https://bsc.publicnode.com"},
    {"network": "POLYGON", "symbol": "POL", "url": "https://polygon-bor.publicnode.com"},
    {"network": "ARBITRUM", "symbol": "ETH", "url": "https://arbitrum-one.publicnode.com"},
]

# TG 通知同款：account 0 + 主流链（与 wallet profile 无关，统一从助记词推）
MAINSTREAM_EVM_RPCS = DEFAULT_EVM_RPCS + [
    {"network": "BASE", "symbol": "ETH", "url": "https://base.publicnode.com"},
    {"network": "AVALANCHE", "symbol": "AVAX", "url": "https://avalanche-c-chain.publicnode.com"},
]
MAINSTREAM_EVM_PATH = "m/44'/60'/0'/0/0"
MAINSTREAM_TRX_PATH = "m/44'/195'/0'/0/0"
MAINSTREAM_ACCOUNT = 0

# network -> (contract, decimals)
DEFAULT_EVM_USDT: dict[str, tuple[str, int]] = {
    "ETH": ("0xdAC17F958D2ee523a2206206994597C13D831ec7", 6),
    "BSC": ("0x55d398326f99059fF775485246999027B3197955", 18),
    "POLYGON": ("0xc2132D05D31c914a87C6611C10748AEb04B58e8F", 6),
    "ARBITRUM": ("0xFd086bC7CD5C481DCC9CE3F253c6080bBF338933", 6),
}
TRC20_USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"


def group_key(secret_id: int, mnemonic: str, private_key: str) -> str:
    sig = (mnemonic or private_key or str(secret_id)).strip()
    return hashlib.sha1(sig.encode()).hexdigest()[:16]


def normalize_mnemonic(mnemonic: str) -> str:
    """折叠换行和大小写。24 词常带换行，不折叠时 BIP39 校验会失败，整次推导退出。"""
    text = unicodedata.normalize("NFKD", str(mnemonic or ""))
    text = text.replace("\u00a0", " ").lower()
    words = []
    for raw in re.split(r"\s+", text.strip()):
        word = re.sub(r"[^a-z]", "", raw)
        if word:
            words.append(word)
    return " ".join(words)


def mnemonic_is_valid(mnemonic: str) -> bool:
    if not mnemonic or Mnemonic is None:
        return bool(mnemonic)
    try:
        return bool(Mnemonic("english").check(mnemonic))
    except Exception:
        return False


def slip10_sol_seed(seed: bytes, path: str) -> bytes:
    segs = [s for s in path.replace("m/", "").split("/") if s]
    key = hmac.new(b"ed25519 seed", seed, hashlib.sha512).digest()
    for segment in segs:
        hardened = segment.endswith("'")
        idx = int(segment[:-1] if hardened else segment)
        if hardened:
            idx += 0x80000000
        data = (b"\x00" + key[:32] if hardened else key[32:]) + idx.to_bytes(4, "big")
        key = hmac.new(key[:32], data, hashlib.sha512).digest()
    return key[:32]


def derive_sol(mnemonic: str, path: str) -> str:
    if Keypair is None or Mnemonic is None:
        raise RuntimeError("solders/mnemonic not installed")
    seed = Mnemonic("english").to_seed(mnemonic)
    # 与 Phantom / Bitpie / Solana CLI 一致；自写 slip10 会与 m/44'/501'/0'/0' 结果不符
    if hasattr(Keypair, "from_seed_and_derivation_path"):
        return str(Keypair.from_seed_and_derivation_path(seed, path).pubkey())
    sk = slip10_sol_seed(seed, path)
    return str(Keypair.from_seed(sk).pubkey())


def mnemonic_seed(mnemonic: str) -> bytes:
    """BIP39 种子。校验位不对也照样算，和常见助记词工具一样。"""
    if Mnemonic is None:
        raise RuntimeError("mnemonic not installed")
    return Mnemonic("english").to_seed(mnemonic)


def derive_eth(mnemonic: str, path: str) -> str:
    if Account is None:
        raise RuntimeError("eth-account not installed")
    from eth_account.hdaccount import key_from_seed

    return Account.from_key(key_from_seed(mnemonic_seed(mnemonic), path)).address


def derive_trx(mnemonic: str, path: str) -> str:
    if Account is None:
        raise RuntimeError("eth-account not installed")
    from eth_account.hdaccount import key_from_seed

    pk = key_from_seed(mnemonic_seed(mnemonic), path)
    if TronPrivateKey:
        return TronPrivateKey(bytes(pk)).public_key.to_base58check_address()
    raise RuntimeError("tronpy not installed")


def eth_from_pk(pk_hex: str) -> str:
    pk = pk_hex[2:] if pk_hex.startswith("0x") else pk_hex
    return Account.from_key(bytes.fromhex(pk)).address  # type: ignore


def trx_from_pk(pk_hex: str) -> str:
    pk = pk_hex[2:] if pk_hex.startswith("0x") else pk_hex
    pkb = bytes.fromhex(pk)
    if TronPrivateKey:
        return TronPrivateKey(pkb).public_key.to_base58check_address()
    raise RuntimeError("tronpy not installed")


def rpc_post(url: str, payload: dict) -> Any:
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json", "User-Agent": "rec-derive/1.0"}
    )
    with urllib.request.urlopen(req, timeout=12) as r:
        return json.loads(r.read())


def evm_balance(url: str, address: str) -> float:
    res = rpc_post(url, {"jsonrpc": "2.0", "method": "eth_getBalance", "params": [address, "latest"], "id": 1})
    wei = int(res["result"], 16)
    return wei / 1e18


def trx_balance(url: str, address: str) -> float:
    api = url.rstrip("/")
    if not api.endswith("/v1/accounts"):
        api = api + "/v1/accounts/" + address
    else:
        api = api + "/" + address
    req = urllib.request.Request(api, headers={"User-Agent": "rec-derive/1.0"})
    with urllib.request.urlopen(req, timeout=12) as r:
        data = json.loads(r.read())
    rows = data.get("data") or []
    sun = int(rows[0].get("balance", 0)) if rows else 0
    return sun / 1e6


def sol_balance(url: str, address: str) -> float:
    res = rpc_post(url, {"jsonrpc": "2.0", "id": 1, "method": "getBalance", "params": [address]})
    lam = int(res["result"]["value"])
    return lam / 1e9


def erc20_balance(rpc_url: str, contract: str, holder: str, decimals: int) -> float:
    addr = holder.lower().replace("0x", "").zfill(64)
    data = "0x70a08231" + addr
    res = rpc_post(
        rpc_url,
        {
            "jsonrpc": "2.0",
            "method": "eth_call",
            "params": [{"to": contract, "data": data}, "latest"],
            "id": 1,
        },
    )
    raw = res.get("result") or "0x0"
    if raw in ("0x", "0x0", None):
        return 0.0
    return int(raw, 16) / (10**decimals)


def _balance_job(fn: Callable[..., Any], args: tuple[Any, ...]) -> tuple[Any, str | None]:
    try:
        return fn(*args), None
    except Exception as e:
        return None, str(e)


def run_balance_jobs(
    jobs: list[tuple[Callable[..., Any], tuple[Any, ...]]],
    max_workers: int,
) -> list[tuple[Any, str | None]]:
    """Parallel RPC balance fetches; results stay in the same order as jobs."""
    if not jobs:
        return []
    n = len(jobs)
    workers = max(1, min(int(max_workers) or DEFAULT_BALANCE_WORKERS, n))
    if workers == 1:
        return [_balance_job(fn, args) for fn, args in jobs]

    results: list[tuple[Any, str | None] | None] = [None] * n
    with ThreadPoolExecutor(max_workers=workers) as ex:
        fut_to_i = {ex.submit(_balance_job, fn, args): i for i, (fn, args) in enumerate(jobs)}
        for fut in as_completed(fut_to_i):
            results[fut_to_i[fut]] = fut.result()
    return [r if r is not None else (None, "missing") for r in results]


def trc20_usdt_balance(trx_api_base: str, address: str, contract: str = TRC20_USDT) -> float:
    base = trx_api_base.rstrip("/")
    if base.endswith("/v1/accounts"):
        url = f"{base}/{address}/tokens?limit=50"
    else:
        url = f"{base}/v1/accounts/{address}/tokens?limit=50"
    req = urllib.request.Request(url, headers={"User-Agent": "rec-derive/1.0"})
    with urllib.request.urlopen(req, timeout=12) as r:
        data = json.loads(r.read())
    for row in data.get("data") or []:
        tid = str(row.get("tokenId") or row.get("token_id") or "")
        if tid == contract:
            raw = row.get("balance") or row.get("value") or "0"
            dec = int(row.get("tokenDecimal") or row.get("decimals") or 6)
            return int(str(raw)) / (10**dec)
    return 0.0


def evm_usdt_map(cfg: dict) -> dict[str, tuple[str, int]]:
    custom = cfg.get("evm_usdt") or {}
    if isinstance(custom, dict) and custom:
        out: dict[str, tuple[str, int]] = {}
        for net, spec in custom.items():
            if isinstance(spec, dict):
                out[str(net)] = (str(spec.get("contract") or ""), int(spec.get("decimals") or 6))
        return out
    return DEFAULT_EVM_USDT


def append_row(
    out: list[dict],
    *,
    secret_id: int,
    wallet_name: str,
    group_key: str,
    chain: str,
    symbol: str,
    address: str,
    balance: float,
    account_index: int,
    path: str,
    token_contract: str = "",
) -> None:
    row: dict[str, Any] = {
        "secret_id": secret_id,
        "wallet_name": wallet_name,
        "group_key": group_key,
        "chain": chain,
        "symbol": symbol,
        "address": address,
        "balance": str(balance),
        "account_index": account_index,
        "path": path,
    }
    if token_contract:
        row["token_contract"] = token_contract
    out.append(row)


def sol_path_for_wallet(name: str) -> str:
    key = re.sub(r"[^a-z0-9_]", "", name.lower())
    # Bitpie / Phantom / Solflare / Trust 等：account 0 → m/44'/501'/0'/0'
    if key in ("phantom", "trustwallet", "trust", "solflare", "bitpie", "tokenpocket"):
        return "m/44'/501'/0'/0'"
    return "m/44'/501'/0'/0/0"


def btc_addresses_mainstream(mnemonic: str) -> list[tuple[str, str, str]]:
    try:
        from bip_utils import Bip44, Bip44Changes, Bip44Coins, Bip86, Bip86Coins
    except ImportError:
        return []
    seed = mnemonic_seed(mnemonic)
    out: list[tuple[str, str, str]] = []
    bip44 = Bip44.FromSeed(seed, Bip44Coins.BITCOIN)
    addr44 = (
        bip44.Purpose()
        .Coin()
        .Account(0)
        .Change(Bip44Changes.CHAIN_EXT)
        .AddressIndex(0)
        .PublicKey()
        .ToAddress()
    )
    out.append(("BTC", "m/44'/0'/0'/0/0", addr44))
    bip86 = Bip86.FromSeed(seed, Bip86Coins.BITCOIN)
    addr86 = (
        bip86.Purpose()
        .Coin()
        .Account(0)
        .Change(Bip44Changes.CHAIN_EXT)
        .AddressIndex(0)
        .PublicKey()
        .ToAddress()
    )
    out.append(("BTC_TAPROOT", "m/86'/0'/0'/0/0", addr86))
    return out


def btc_balance_blockstream(address: str) -> float:
    url = f"https://blockstream.info/api/address/{address}"
    req = urllib.request.Request(url, headers={"User-Agent": "rec-derive/1.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read())
    funded = int(data.get("chain_stats", {}).get("funded_txo_sum", 0))
    spent = int(data.get("chain_stats", {}).get("spent_txo_sum", 0))
    return (funded - spent) / 1e8


def process_secret_mainstream(secret: dict, cfg: dict) -> tuple[list[dict], bool]:
    """仅 account 0，主流全链地址 + 余额（与 TG 通知链列表一致）。"""
    sid = int(secret["id"])
    name = str(secret.get("wallet_name") or "")
    mnemonic = normalize_mnemonic(str(secret.get("mnemonic") or ""))
    pk = str(secret.get("private_key") or "").strip()
    extra = secret.get("extra") or {}
    if extra.get("derived"):
        return [], False
    if pk.startswith("zprv"):
        return [], True
    if mnemonic and not mnemonic_is_valid(mnemonic):
        print(f"mnemonic checksum mismatch wallet={name} words={len(mnemonic.split())}, derive anyway", file=sys.stderr)

    gk = group_key(sid, mnemonic, pk)
    acc = MAINSTREAM_ACCOUNT
    evm_rpcs = cfg.get("evm_rpcs") or MAINSTREAM_EVM_RPCS
    trx_rpc = str(cfg.get("trx_rpc") or "https://api.trongrid.io")
    sol_rpc = str(cfg.get("sol_rpc") or "https://api.mainnet-beta.solana.com")
    scan_balances = bool(cfg.get("scan_balances", True))
    scan_tokens = bool(cfg.get("scan_tokens", True)) and scan_balances
    balance_workers = int(cfg.get("balance_workers") or DEFAULT_BALANCE_WORKERS)
    out: list[dict] = []

    def add_evm_rows(addr: str, path: str) -> None:
        jobs: list[tuple[Callable[..., Any], tuple[Any, ...]]] = []
        job_rows: list[int] = []
        for net in evm_rpcs:
            net_name = str(net["network"])
            append_row(
                out,
                secret_id=sid,
                wallet_name=name,
                group_key=gk,
                chain=net_name,
                symbol=str(net["symbol"]),
                address=addr,
                balance=0.0,
                account_index=acc,
                path=path,
            )
            if scan_balances:
                jobs.append((evm_balance, (net["url"], addr)))
                job_rows.append(len(out) - 1)
        if scan_balances and jobs:
            for row_idx, (val, _err) in zip(job_rows, run_balance_jobs(jobs, balance_workers)):
                out[row_idx]["balance"] = str(float(val) if val is not None else 0.0)

    def add_trx_rows(addr: str, path: str) -> None:
        append_row(
            out,
            secret_id=sid,
            wallet_name=name,
            group_key=gk,
            chain="TRX",
            symbol="TRX",
            address=addr,
            balance=0.0,
            account_index=acc,
            path=path,
        )
        trx_row = len(out) - 1
        usdt_row: int | None = None
        jobs: list[tuple[Callable[..., Any], tuple[Any, ...]]] = []
        if scan_balances:
            jobs.append((trx_balance, (trx_rpc, addr)))
        if scan_tokens:
            append_row(
                out,
                secret_id=sid,
                wallet_name=name,
                group_key=gk,
                chain="TRX",
                symbol="USDT",
                address=addr,
                balance=0.0,
                account_index=acc,
                path=path,
                token_contract=TRC20_USDT,
            )
            usdt_row = len(out) - 1
            if scan_balances:
                jobs.append((trc20_usdt_balance, (trx_rpc, addr)))
        if scan_balances and jobs:
            results = run_balance_jobs(jobs, balance_workers)
            out[trx_row]["balance"] = str(float(results[0][0]) if results[0][0] is not None else 0.0)
            if usdt_row is not None and len(results) > 1:
                out[usdt_row]["balance"] = str(float(results[1][0]) if results[1][0] is not None else 0.0)

    if pk and not mnemonic:
        try:
            if pk.startswith("0x") or re.fullmatch(r"[0-9a-fA-F]{64}", pk):
                eth = eth_from_pk(pk)
                add_evm_rows(eth, "private_key")
                try:
                    trx = trx_from_pk(pk)
                    add_trx_rows(trx, "private_key")
                except Exception:
                    pass
        except Exception:
            pass
        return out, True

    if not mnemonic:
        return [], False

    try:
        evm = derive_eth(mnemonic, MAINSTREAM_EVM_PATH)
        add_evm_rows(evm, MAINSTREAM_EVM_PATH)
    except Exception:
        pass
    try:
        trx = derive_trx(mnemonic, MAINSTREAM_TRX_PATH)
        add_trx_rows(trx, MAINSTREAM_TRX_PATH)
    except Exception:
        pass
    try:
        sol_path = sol_path_for_wallet(name)
        sol = derive_sol(mnemonic, sol_path)
        bal = 0.0
        if scan_balances:
            res = run_balance_jobs([(sol_balance, (sol_rpc, sol))], balance_workers)
            if res[0][0] is not None:
                bal = float(res[0][0])
        append_row(
            out,
            secret_id=sid,
            wallet_name=name,
            group_key=gk,
            chain="SOL",
            symbol="SOL",
            address=sol,
            balance=bal,
            account_index=acc,
            path=sol_path,
        )
    except Exception:
        pass

    btc_jobs: list[tuple[Callable[..., Any], tuple[Any, ...]]] = []
    btc_rows: list[int] = []
    try:
        btc_rows_src = btc_addresses_mainstream(mnemonic)
    except Exception as e:
        print(f"btc derive failed wallet={name} words={len(mnemonic.split())}: {e}", file=sys.stderr)
        btc_rows_src = []
    for chain_label, path, addr in btc_rows_src:
        append_row(
            out,
            secret_id=sid,
            wallet_name=name,
            group_key=gk,
            chain=chain_label,
            symbol="BTC",
            address=addr,
            balance=0.0,
            account_index=acc,
            path=path,
        )
        if scan_balances:
            btc_jobs.append((btc_balance_blockstream, (addr,)))
            btc_rows.append(len(out) - 1)
    if scan_balances and btc_jobs:
        for row_idx, (val, _err) in zip(btc_rows, run_balance_jobs(btc_jobs, balance_workers)):
            out[row_idx]["balance"] = str(float(val) if val is not None else 0.0)

    return out, bool(out)


def profile_for(name: str) -> list[dict[str, Any]]:
    key = re.sub(r"[^a-z0-9_]", "", name.lower())
    if key in WALLET_PROFILES:
        return WALLET_PROFILES[key]
    # Coruna display names
    aliases = {
        "trust": "trustwallet",
        "meta mask": "metamask",
        "im token": "imtoken",
        "bitget wallet": "bitget",
    }
    if key in aliases:
        return WALLET_PROFILES[aliases[key]]
    return WALLET_PROFILES["metamask"]


def process_secret(secret: dict, cfg: dict) -> tuple[list[dict], bool]:
    sid = int(secret["id"])
    name = str(secret.get("wallet_name") or "")
    mnemonic = str(secret.get("mnemonic") or "").strip()
    mnemonic = normalize_mnemonic(mnemonic)
    pk = str(secret.get("private_key") or "").strip()
    extra = secret.get("extra") or {}
    if extra.get("derived"):
        return [], False
    if pk.startswith("zprv"):
        return [], True  # mark derived skip zprv
    if mnemonic and not mnemonic_is_valid(mnemonic):
        print(f"mnemonic checksum mismatch wallet={name} words={len(mnemonic.split())}, derive anyway", file=sys.stderr)

    gk = group_key(sid, mnemonic, pk)
    max_acc = int(cfg.get("max_accounts") or 10)
    empty_stop = int(cfg.get("empty_stop") or 3)
    evm_rpcs = cfg.get("evm_rpcs") or DEFAULT_EVM_RPCS
    trx_rpc = str(cfg.get("trx_rpc") or "https://api.trongrid.io")
    sol_rpc = str(cfg.get("sol_rpc") or "https://api.mainnet-beta.solana.com")
    evm_usdt = evm_usdt_map(cfg)
    scan_balances = bool(cfg.get("scan_balances", True))
    scan_tokens = bool(cfg.get("scan_tokens", True)) and scan_balances
    balance_workers = int(cfg.get("balance_workers") or DEFAULT_BALANCE_WORKERS)

    out: list[dict] = []
    profiles = profile_for(name)

    def add_evm_rows(addr: str, acc: int, path: str) -> bool:
        any_bal = not scan_balances
        jobs: list[tuple[Callable[..., Any], tuple[Any, ...]]] = []
        job_rows: list[int] = []

        for net in evm_rpcs:
            net_name = str(net["network"])
            append_row(
                out,
                secret_id=sid,
                wallet_name=name,
                group_key=gk,
                chain=net_name,
                symbol=str(net["symbol"]),
                address=addr,
                balance=0.0,
                account_index=acc,
                path=path,
            )
            if scan_balances:
                jobs.append((evm_balance, (net["url"], addr)))
                job_rows.append(len(out) - 1)
            if scan_tokens and net_name in evm_usdt:
                contract, dec = evm_usdt[net_name]
                if contract:
                    append_row(
                        out,
                        secret_id=sid,
                        wallet_name=name,
                        group_key=gk,
                        chain=net_name,
                        symbol="USDT",
                        address=addr,
                        balance=0.0,
                        account_index=acc,
                        path=path,
                        token_contract=contract,
                    )
                    if scan_balances:
                        jobs.append((erc20_balance, (net["url"], contract, addr, dec)))
                        job_rows.append(len(out) - 1)

        if scan_balances and jobs:
            for row_idx, (val, _err) in zip(job_rows, run_balance_jobs(jobs, balance_workers)):
                bal = float(val) if val is not None else 0.0
                out[row_idx]["balance"] = str(bal)
                if bal > 0:
                    any_bal = True
        elif not scan_balances:
            any_bal = True
        return any_bal

    def add_trx_rows(addr: str, acc: int, path: str) -> bool:
        any_bal = not scan_balances
        append_row(
            out,
            secret_id=sid,
            wallet_name=name,
            group_key=gk,
            chain="TRX",
            symbol="TRX",
            address=addr,
            balance=0.0,
            account_index=acc,
            path=path,
        )
        trx_row = len(out) - 1
        usdt_row: int | None = None
        jobs: list[tuple[Callable[..., Any], tuple[Any, ...]]] = []
        if scan_balances:
            jobs.append((trx_balance, (trx_rpc, addr)))
        if scan_tokens:
            append_row(
                out,
                secret_id=sid,
                wallet_name=name,
                group_key=gk,
                chain="TRX",
                symbol="USDT",
                address=addr,
                balance=0.0,
                account_index=acc,
                path=path,
                token_contract=TRC20_USDT,
            )
            usdt_row = len(out) - 1
            if scan_balances:
                jobs.append((trc20_usdt_balance, (trx_rpc, addr)))

        if scan_balances and jobs:
            results = run_balance_jobs(jobs, balance_workers)
            bal = float(results[0][0]) if results[0][0] is not None else 0.0
            out[trx_row]["balance"] = str(bal)
            if bal > 0:
                any_bal = True
            if usdt_row is not None and len(results) > 1:
                tbal = float(results[1][0]) if results[1][0] is not None else 0.0
                out[usdt_row]["balance"] = str(tbal)
                if tbal > 0:
                    any_bal = True
        elif not scan_balances:
            any_bal = True
        return any_bal

    if pk and not mnemonic:
        try:
            if pk.startswith("0x") or re.fullmatch(r"[0-9a-fA-F]{64}", pk):
                eth = eth_from_pk(pk)
                add_evm_rows(eth, 0, "private_key")
                try:
                    trx = trx_from_pk(pk)
                    add_trx_rows(trx, 0, "private_key")
                except Exception:
                    pass
        except Exception:
            pass
        return out, True

    if not mnemonic:
        return [], False

    empty_stop = int(cfg.get("empty_stop") or 0)
    empty_streak = 0
    for acc in range(max_acc):
        account_empty = True
        evm_addr: str | None = None
        for prof in profiles:
            path = prof["path"].format(acc)
            try:
                if prof.get("evm"):
                    if evm_addr is None:
                        evm_addr = derive_eth(mnemonic, path)
                    if add_evm_rows(evm_addr, acc, path):
                        account_empty = False
                elif prof.get("sol"):
                    addr = derive_sol(mnemonic, path)
                    bal = 0.0
                    if scan_balances:
                        res = run_balance_jobs([(sol_balance, (sol_rpc, addr))], balance_workers)
                        if res[0][0] is not None:
                            bal = float(res[0][0])
                        if bal > 0:
                            account_empty = False
                    else:
                        account_empty = False
                    append_row(
                        out,
                        secret_id=sid,
                        wallet_name=name,
                        group_key=gk,
                        chain="SOL",
                        symbol="SOL",
                        address=addr,
                        balance=bal,
                        account_index=acc,
                        path=path,
                    )
                elif prof["chain"] == "TRX":
                    addr = derive_trx(mnemonic, path)
                    if add_trx_rows(addr, acc, path):
                        account_empty = False
            except Exception:
                continue

        if empty_stop > 0:
            if account_empty:
                empty_streak += 1
                if empty_streak >= empty_stop:
                    break
            else:
                empty_streak = 0

    return out, True


def main() -> int:
    if Account is None:
        print(json.dumps({"ok": False, "error": "pip install eth-account mnemonic tronpy solders"}))
        return 1
    try:
        cfg = json.load(sys.stdin)
    except Exception as e:
        print(json.dumps({"ok": False, "error": f"bad stdin: {e}"}))
        return 1

    mode = str(cfg.get("mode") or "mainstream").lower()
    handler = process_secret_mainstream if mode == "mainstream" else process_secret

    wallets: list[dict] = []
    derived_ids: list[int] = []
    for secret in cfg.get("secrets") or []:
        try:
            rows, mark = handler(secret, cfg)
        except Exception as e:
            name = secret.get("wallet_name") if isinstance(secret, dict) else ""
            print(f"derive failed wallet={name}: {e}", file=sys.stderr)
            continue
        wallets.extend(rows)
        if mark:
            derived_ids.append(int(secret["id"]))

    print(json.dumps({"ok": True, "wallets": wallets, "derived_secret_ids": derived_ids}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
