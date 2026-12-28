#!/usr/bin/env python3
"""
从 decrypted / payload_wallet_decrypted.json 读取所有助记词，
只推导 TG 通知那种「主流链、account 0」并计时。

用法:
  python3 test_derive_mainstream.py /path/to/payload_wallet_decrypted.json
  python3 test_derive_mainstream.py /path/to.json --with-balances
  python3 test_derive_mainstream.py /path/to.json --compare-full
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

# 同目录模块
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from derive_war import secrets_from_export  # noqa: E402
import derive_wallets as dw  # noqa: E402

# 与 TG 余额块接近的主流 RPC（同一 EVM 地址查多链）
MAINSTREAM_EVM = [
    {"network": "ETH", "symbol": "ETH", "url": "https://ethereum.publicnode.com"},
    {"network": "BSC", "symbol": "BNB", "url": "https://bsc.publicnode.com"},
    {"network": "POLYGON", "symbol": "POL", "url": "https://polygon-bor.publicnode.com"},
    {"network": "ARBITRUM", "symbol": "ETH", "url": "https://arbitrum-one.publicnode.com"},
    {"network": "BASE", "symbol": "ETH", "url": "https://base.publicnode.com"},
    {"network": "AVALANCHE", "symbol": "AVAX", "url": "https://avalanche-c-chain.publicnode.com"},
]

ACCOUNT = 0
EVM_PATH = "m/44'/60'/0'/0/0"
TRX_PATH = "m/44'/195'/0'/0/0"
SOL_PATH = "m/44'/501'/0'/0'"  # trust / phantom 常用
SOL_PATH_ALT = "m/44'/501'/0'/0/0"  # imtoken / coin98


def _btc_addresses(mnemonic: str) -> list[tuple[str, str, str]]:
    """(label, path, address) — 需要 bip_utils。"""
    try:
        from bip_utils import Bip39SeedGenerator, Bip44, Bip44Changes, Bip44Coins, Bip86, Bip86Coins
    except ImportError:
        return []
    seed = Bip39SeedGenerator(mnemonic).Generate()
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


def derive_mainstream_for_mnemonic(mnemonic: str, wallet_name: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    m = mnemonic.strip()
    if not m:
        return rows

    evm = dw.derive_eth(m, EVM_PATH)
    rows.append(
        {"wallet": wallet_name, "chain": "EVM", "symbol": "ETH", "address": evm, "path": EVM_PATH}
    )

    try:
        trx = dw.derive_trx(m, TRX_PATH)
        rows.append({"wallet": wallet_name, "chain": "TRX", "symbol": "TRX", "address": trx, "path": TRX_PATH})
    except Exception as e:
        rows.append({"wallet": wallet_name, "chain": "TRX", "symbol": "TRX", "error": str(e)})

    sol_path = SOL_PATH if wallet_name.lower() in ("phantom", "trustwallet", "trust") else SOL_PATH_ALT
    try:
        sol = dw.derive_sol(m, sol_path)
        rows.append({"wallet": wallet_name, "chain": "SOL", "symbol": "SOL", "address": sol, "path": sol_path})
    except Exception as e:
        rows.append({"wallet": wallet_name, "chain": "SOL", "symbol": "SOL", "error": str(e)})

    for label, path, addr in _btc_addresses(m):
        rows.append({"wallet": wallet_name, "chain": label, "symbol": "BTC", "address": addr, "path": path})

    # EVM 同地址多链只存一份地址，余额阶段再按 network 查
    for net in MAINSTREAM_EVM:
        if net["network"] == "ETH":
            continue
        rows.append(
            {
                "wallet": wallet_name,
                "chain": net["network"],
                "symbol": net["symbol"],
                "address": evm,
                "path": EVM_PATH,
                "evm_alias": True,
            }
        )
    return rows


def _btc_balance_blockstream(addr: str) -> float:
    import urllib.request

    url = f"https://blockstream.info/api/address/{addr}"
    req = urllib.request.Request(url, headers={"User-Agent": "rec-mainstream-test/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read())
    funded = int(data.get("chain_stats", {}).get("funded_txo_sum", 0))
    spent = int(data.get("chain_stats", {}).get("spent_txo_sum", 0))
    return (funded - spent) / 1e8


def scan_balances_mainstream(
    rows: list[dict[str, Any]],
    *,
    balance_workers: int = dw.DEFAULT_BALANCE_WORKERS,
) -> list[dict[str, Any]]:
    trx_rpc = "https://api.trongrid.io"
    sol_rpc = "https://api.mainnet-beta.solana.com"
    evm_addr: str | None = None
    trx_addr: str | None = None
    sol_addr: str | None = None
    btc_addrs: list[tuple[str, str]] = []

    for r in rows:
        if r.get("error"):
            continue
        ch = r["chain"]
        if ch == "EVM" or r.get("evm_alias"):
            evm_addr = r["address"]
        elif ch == "TRX":
            trx_addr = r["address"]
        elif ch == "SOL":
            sol_addr = r["address"]
        elif ch in ("BTC", "BTC_TAPROOT"):
            btc_addrs.append((ch, r["address"]))

    jobs: list[tuple[Any, tuple[Any, ...]]] = []
    meta: list[dict[str, Any]] = []

    if evm_addr:
        for net in MAINSTREAM_EVM:
            jobs.append((dw.evm_balance, (net["url"], evm_addr)))
            meta.append(
                {
                    "chain": net["network"],
                    "symbol": net["symbol"],
                    "address": evm_addr,
                }
            )

    if trx_addr:
        jobs.append((dw.trx_balance, (trx_rpc, trx_addr)))
        meta.append({"chain": "TRX", "symbol": "TRX", "address": trx_addr})
        jobs.append((dw.trc20_usdt_balance, (trx_rpc, trx_addr)))
        meta.append({"chain": "TRX", "symbol": "USDT", "address": trx_addr})

    if sol_addr:
        jobs.append((dw.sol_balance, (sol_rpc, sol_addr)))
        meta.append({"chain": "SOL", "symbol": "SOL", "address": sol_addr})

    for label, addr in btc_addrs:
        jobs.append((_btc_balance_blockstream, (addr,)))
        meta.append({"chain": label, "symbol": "BTC", "address": addr})

    t0 = time.perf_counter()
    results = dw.run_balance_jobs(jobs, balance_workers)
    batch_ms = round((time.perf_counter() - t0) * 1000, 1)

    balances: list[dict[str, Any]] = []
    for spec, (val, err) in zip(meta, results):
        balances.append(
            {
                **spec,
                "balance": val,
                "error": err,
                "rpc_batch_ms": batch_ms,
            }
        )
    return balances


def run_full_derive_addresses_only(secrets: list[dict], max_accounts: int = 10) -> tuple[float, int]:
    cfg = {
        "secrets": secrets,
        "max_accounts": max_accounts,
        "empty_stop": 0,
        "scan_balances": False,
        "scan_tokens": False,
    }
    derive_py = HERE / "derive_wallets.py"
    t0 = time.perf_counter()
    p = subprocess.run(
        [sys.executable, str(derive_py)],
        input=json.dumps(cfg),
        capture_output=True,
        text=True,
    )
    elapsed = time.perf_counter() - t0
    if p.returncode != 0:
        raise RuntimeError(p.stderr or p.stdout)
    data = json.loads(p.stdout)
    return elapsed, len(data.get("wallets") or [])


def main() -> int:
    ap = argparse.ArgumentParser(description="主流链 account0 推导 + 计时")
    ap.add_argument(
        "json_path",
        nargs="?",
        default=str(Path.home() / "Documents/bbbbb/payload_wallet_decrypted.json"),
        help="payload_wallet_decrypted.json 或 decrypted.json",
    )
    ap.add_argument("--with-balances", action="store_true", help="串行查主流链余额（会访问公网 RPC）")
    ap.add_argument("--compare-full", action="store_true", help="对比 derive_wallets max_accounts=10 仅地址")
    ap.add_argument(
        "-o",
        "--output",
        help="结果写入 JSON 文件（默认：输入文件同目录 mainstream_account0_balances.json）",
    )
    args = ap.parse_args()

    path = Path(args.json_path)
    if not path.is_file():
        print(json.dumps({"ok": False, "error": f"文件不存在: {path}"}, ensure_ascii=False))
        return 1

    export = json.loads(path.read_text())
    secrets = secrets_from_export(export if isinstance(export, dict) else {})
    mn_secrets = [s for s in secrets if str(s.get("mnemonic") or "").strip()]
    if not mn_secrets:
        print(json.dumps({"ok": False, "error": "没有助记词"}, ensure_ascii=False))
        return 1

    report: dict[str, Any] = {
        "ok": True,
        "file": str(path),
        "mnemonic_secrets": len(mn_secrets),
        "total_secrets_in_file": len(secrets),
    }

    t_derive0 = time.perf_counter()
    all_rows: list[dict[str, Any]] = []
    per_secret: list[dict[str, Any]] = []
    for s in mn_secrets:
        t0 = time.perf_counter()
        rows = derive_mainstream_for_mnemonic(str(s["mnemonic"]), str(s.get("wallet_name") or ""))
        dt = time.perf_counter() - t0
        all_rows.extend(rows)
        per_secret.append(
            {
                "id": s["id"],
                "wallet_name": s.get("wallet_name"),
                "address_lines": len([r for r in rows if not r.get("evm_alias")]),
                "derive_ms": round(dt * 1000, 2),
            }
        )
    derive_ms = round((time.perf_counter() - t_derive0) * 1000, 1)
    report["mainstream"] = {
        "account_index": ACCOUNT,
        "total_row_records": len(all_rows),
        "unique_address_lines_approx": sum(p["address_lines"] for p in per_secret),
        "derive_total_ms": derive_ms,
        "per_mnemonic": per_secret,
        "sample": [r for r in all_rows if not r.get("evm_alias")][:8],
    }

    if args.with_balances:
        t_bal0 = time.perf_counter()
        bal_reports: list[dict[str, Any]] = []
        rpc_calls = 0
        for s in mn_secrets:
            rows = derive_mainstream_for_mnemonic(str(s["mnemonic"]), str(s.get("wallet_name") or ""))
            addr_lines = [r for r in rows if not r.get("evm_alias") and r.get("address")]
            t0 = time.perf_counter()
            bals = scan_balances_mainstream(rows)
            rpc_calls += len(bals)
            bal_reports.append(
                {
                    "wallet_name": s.get("wallet_name"),
                    "id": s["id"],
                    "account_index": ACCOUNT,
                    "addresses": addr_lines,
                    "rpc_calls": len(bals),
                    "balance_scan_ms": round((time.perf_counter() - t0) * 1000, 1),
                    "balances": bals,
                }
            )
        report["mainstream"]["balance_scan_total_ms"] = round((time.perf_counter() - t_bal0) * 1000, 1)
        report["mainstream"]["balance_rpc_calls"] = rpc_calls
        report["mainstream"]["balance_by_mnemonic"] = bal_reports

    if args.compare_full:
        try:
            t_full, n_rows = run_full_derive_addresses_only(secrets, max_accounts=10)
            report["full_derive_wallets"] = {
                "max_accounts": 10,
                "scan_balances": False,
                "elapsed_ms": round(t_full * 1000, 1),
                "rows": n_rows,
                "secrets": len(secrets),
            }
        except Exception as e:
            report["full_derive_wallets"] = {"error": str(e)}

    text = json.dumps(report, ensure_ascii=False, indent=2)
    out_path: Path | None = None
    if args.output:
        out_path = Path(args.output)
    elif args.with_balances:
        out_path = path.parent / "mainstream_account0_balances.json"
    if out_path is not None:
        out_path.write_text(text + "\n", encoding="utf-8")
        report["saved_to"] = str(out_path.resolve())
        text = json.dumps(report, ensure_ascii=False, indent=2)

    print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
