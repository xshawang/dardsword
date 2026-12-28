#!/usr/bin/env python3
"""把 decrypted.json 转成 derive_wallets.py 输入并执行。
用法: derive_war.py decrypted.json [max_accounts] [--addresses-only]
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path


def secrets_from_export(export: dict) -> list[dict]:
    out: list[dict] = []
    sid = 1
    for wname, entry in export.items():
        if not isinstance(entry, dict):
            continue
        for row in entry.get("mnemonics") or []:
            m = str(row.get("mnemonic") or "").strip()
            if m:
                out.append(
                    {
                        "id": sid,
                        "wallet_name": wname,
                        "mnemonic": m,
                        "private_key": "",
                        "extra": {"type": "mnemonic"},
                    }
                )
                sid += 1
        for row in entry.get("privateKeys") or []:
            pk = str(row.get("privateKey") or "").strip()
            if pk:
                out.append(
                    {
                        "id": sid,
                        "wallet_name": wname,
                        "mnemonic": "",
                        "private_key": pk,
                        "extra": {"type": "private_key"},
                    }
                )
                sid += 1
        for row in entry.get("zprvs") or []:
            z = str(row.get("zprv") or "").strip()
            if z:
                out.append(
                    {
                        "id": sid,
                        "wallet_name": wname,
                        "mnemonic": "",
                        "private_key": z,
                        "extra": {"type": "zprv"},
                    }
                )
                sid += 1
    return out


def filter_secrets_for_derive(secrets: list[dict]) -> list[dict]:
    """只推导助记词，私钥 / zprv 不参与。"""
    return [s for s in secrets if str(s.get("mnemonic") or "").strip()]


def main() -> int:
    if len(sys.argv) < 2:
        print("用法: derive_war.py decrypted.json [max_accounts] [--addresses-only]", file=sys.stderr)
        return 1
    flags = set(sys.argv[1:])
    addresses_only = "--addresses-only" in flags or "-A" in flags
    positional = [a for a in sys.argv[1:] if not a.startswith("-")]
    dec_path = Path(positional[0])
    max_acc = int(positional[1]) if len(positional) > 1 else 1
    export = json.loads(dec_path.read_text())
    if isinstance(export, list):
        export = {} if not export else {}
    if not isinstance(export, dict):
        print("decrypted.json 格式不对（应为钱包名 → 密钥对象）", file=sys.stderr)
        return 1
    secrets = filter_secrets_for_derive(secrets_from_export(export))
    if not secrets:
        print(
            json.dumps(
                {
                    "ok": True,
                    "secrets": 0,
                    "rows": 0,
                    "message": "没有可推导的助记词/私钥（换真实 war 包或检查解密）",
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0
    cfg = {
        "secrets": secrets,
        "mode": "mainstream",
        "max_accounts": max_acc,
        "empty_stop": 0,
        "scan_balances": not addresses_only,
        "scan_tokens": not addresses_only,
    }
    derive = Path(__file__).with_name("derive_wallets.py")
    p = subprocess.run(
        [sys.executable, str(derive)],
        input=json.dumps(cfg),
        capture_output=True,
        text=True,
    )
    if p.returncode != 0:
        print(p.stderr or p.stdout, file=sys.stderr)
        return p.returncode
    data = json.loads(p.stdout)
    wallets = data.get("wallets") or []
    by_wallet: dict[str, int] = {}
    for w in wallets:
        if not isinstance(w, dict):
            continue
        n = str(w.get("wallet_name") or "")
        if n:
            by_wallet[n] = by_wallet.get(n, 0) + 1
    secret_wallets: dict[str, int] = {}
    for s in secrets:
        n = str(s.get("wallet_name") or "")
        if n:
            secret_wallets[n] = secret_wallets.get(n, 0) + 1
    print(
        json.dumps(
            {
                "ok": data.get("ok"),
                "secrets": len(secrets),
                "secrets_by_wallet": secret_wallets,
                "rows": len(wallets),
                "rows_by_wallet": by_wallet,
                "sample": wallets[:5],
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
