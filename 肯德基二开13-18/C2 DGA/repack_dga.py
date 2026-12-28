#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
repack_dga.py
功能: 批量解密所有 .min.js → 随机生成 DGA 种子并修改 → 回编译为 .min.js
     保证每个输出文件与原文件字节大小完全一致（对 iOS 兼容性至关重要）。

用法:
    python repack_dga.py [-n 512] [-o dga_domains_new.txt] [--tld cfd] [--tld-count 3]

    -n/--count      每个种子生成多少个域名（默认 512）
    -o/--out        域名列表输出文件（默认 dga_domains_new.txt）
    --tld           指定必须命中的域名后缀（不带点号，如 cfd/online/icu，大小写不敏感）。
                    deployment、reporting 两个种子仍然各自完全随机生成，不会拼接/固定前缀；
                    脚本会检查每个种子生成的前 --tld-count 个域名，要求 deployment 和
                    reporting 两个种子必须各自都命中指定后缀，两个条件同时成立才通过校验；
                    否则丢弃重新生成一组随机种子再试，直到满足为止。
                    不传该参数则不做后缀过滤，保持原有随机行为。
    --tld-count     配合 --tld 使用，检查每个种子生成的前多少个域名（默认 3）。

    示例: 只要 .cfd 后缀的域名，检查前 3 个:
        python repack_dga.py --tld cfd --tld-count 3

输出:
    - 每个 <hash>_new.min.js (10 个文件，字节大小各自与原文件一致)
    - 控制台输出新的 deployment / reporting 种子
    - 生成新种子对应的 DGA 域名列表，写入当前目录文件

文件分组:
    Group A (104184B): 1d0df5a0, 242a0afb, 630c2b42, 7cb20652, 7f208248
    Group B (104564B): 039c68f0, 34736715, 65704c07, 6bac8b93, 743312ca
    同组内解密后容器内容完全一致，仅 ChaCha20 密钥不同。
"""
import os
import sys
import struct
import lzma
import secrets
import argparse
import zlib

from Crypto.Cipher import ChaCha20

# ============================================================================
# DGA 域名生成算法 (来自 dga_generator.py, 由 IDA 逆向 PLServerPool 得出)
# ============================================================================

_MURMUR_SEED_CONST = 0x9E3779B1
_MURMUR_MULTIPLIER = 0x5BD1E995
_U32_MASK = 0xFFFFFFFF

_ALPHABET_WITH_HYPHEN = "abcdefghijklmnopqrstuvwxyz0123456789-"
_ALPHABET_NO_HYPHEN = "abcdefghijklmnopqrstuvwxyz0123456789"

TLDS = [
    ".com", ".net", ".org", ".cc", ".so",
    ".online", ".cfd", ".site", ".lol", ".net",
    ".live", ".store", ".app", ".icu", ".info",
]


def _mask_u32(value: int) -> int:
    return value & _U32_MASK


def murmurhash2_32(data: bytes, seed: int) -> int:
    length = len(data)
    h = _mask_u32(seed ^ length)
    i = 0
    while length >= 4:
        k = int.from_bytes(data[i:i + 4], 'little')
        k = _mask_u32(k * _MURMUR_MULTIPLIER)
        k ^= (k >> 24)
        k = _mask_u32(k * _MURMUR_MULTIPLIER)
        h = _mask_u32(h * _MURMUR_MULTIPLIER)
        h ^= k
        i += 4
        length -= 4
    if length == 3:
        h ^= data[i + 2] << 16
    if length >= 2:
        h ^= data[i + 1] << 8
    if length >= 1:
        h ^= data[i]
        h = _mask_u32(h * _MURMUR_MULTIPLIER)
    h ^= (h >> 13)
    h = _mask_u32(h * _MURMUR_MULTIPLIER)
    h ^= (h >> 15)
    return h


def _xorshift_step(value: int) -> int:
    value = _mask_u32(value)
    step1 = _mask_u32(value ^ _mask_u32(value << 13))
    step2 = _mask_u32(step1 ^ (step1 >> 17))
    step3 = _mask_u32(step2 ^ _mask_u32(step2 << 5))
    return step3


def _generate_one_domain(seed: str, index: int, seed_base_hash: int) -> str:
    mixed = (seed + str(index)).encode('utf-8')
    per_index_hash = murmurhash2_32(mixed, _MURMUR_SEED_CONST) ^ seed_base_hash
    if per_index_hash == 0:
        per_index_hash = 1

    state = _xorshift_step(per_index_hash)
    label_length = (state % 9) | 0x10

    state = _xorshift_step(state)
    first_char = _ALPHABET_NO_HYPHEN[state % len(_ALPHABET_NO_HYPHEN)]

    label_chars = [first_char]
    previous_char = first_char
    for _ in range(label_length - 2):
        state = _xorshift_step(state)
        alphabet = _ALPHABET_NO_HYPHEN if previous_char == '-' else _ALPHABET_WITH_HYPHEN
        current_char = alphabet[state % len(alphabet)]
        label_chars.append(current_char)
        previous_char = current_char

    state = _xorshift_step(state)
    last_char = _ALPHABET_NO_HYPHEN[state % len(_ALPHABET_NO_HYPHEN)]
    label_chars.append(last_char)

    state = _xorshift_step(state)
    tld = TLDS[state % len(TLDS)]

    label = "".join(label_chars)
    return f"www.{label}{tld}"


def generate_domains(seed: str, count: int) -> list:
    seed_base_hash = murmurhash2_32(seed.encode('utf-8'), _MURMUR_SEED_CONST)
    return [_generate_one_domain(seed, index, seed_base_hash) for index in range(count)]


def seed_matches_tld(seed: str, count: int, target_tld: str) -> bool:
    """检查某个种子生成的前 count 个域名中，是否至少有一个的 TLD 等于 target_tld。

    target_tld 形如 "cfd"（不带点号，大小写不敏感）。
    用于 --tld 过滤：只要前 N 个里命中一个即算通过。
    """
    if not target_tld:
        return True
    suffix = "." + target_tld.lower().lstrip(".")
    front = generate_domains(seed, count)
    return any(domain.lower().endswith(suffix) for domain in front)

# ============================================================================
# 文件清单: 每个文件的 ChaCha20 密钥 + 容器内种子偏移 + 原始大小
# ============================================================================

ROOT = os.path.dirname(os.path.abspath(__file__))
JS_DIR = os.path.join(ROOT, "js")
RESULT_DIR = os.path.join(ROOT, "result")
NONCE = b'\x00' * 8
SEED_LENGTH = 32

# Group A: container=362080B, min.js=104184B, XZ目标=104176B
# 种子在容器内的绝对偏移: deploy=0x410E5, report=0x41106
GROUP_A = {
    "target_xz": 104176,
    "container_size": 362080,
    "deploy_off": 0x410E5,
    "report_off": 0x41106,
    "files": [
        ("1d0df5a0a12a20aa8b0c8aeb660742268f311d19", "e911b14d19a64bbfbaab5290d94562b4f91497b0381f80d1d598a8515b065c1d"),
        ("242a0afb1d88b83e9a1a5b570fed6778def892fc", "67a37359ad3e7a67cdc845777877c3568222ffab5f2d1b0d842106cea320189b"),
        ("630c2b42300333d91588353d43afab9ec8325e09", "75c803ca046bbd54ee11c49874692987987d0f0ed1c2bfa291e20b75c33d8797"),
        ("7cb20652ef7156e931f894dd3d99f24601b80368", "4eb362e059e8a6c759a648dede5e616fdf99fedf384b91e8ced94a0e41bf2587"),
        ("7f208248c748f97956fe4a7cf246c91235852e67", "8808834fb2656ff937e6e0f737f1074790bd8be6cd62ddf7dd6133a04c4eb471"),
    ],
}

# Group B: container=347496B, min.js=104564B, XZ目标=104556B
# 种子在容器内的绝对偏移: deploy=0x3D0ED, report=0x3D10E
GROUP_B = {
    "target_xz": 104556,
    "container_size": 347496,
    "deploy_off": 0x3D0ED,
    "report_off": 0x3D10E,
    "files": [
        ("039c68f0ca742a85e94516818385a9eca2e204d8", "41080698d8009de47825e61b463ab866d03d7a2bc24879cb70bc84e852c570a1"),
        ("347367155da44f3efcc9053337913061079610b9", "ff6a753ba3a647cd3373db375d2c9a2ddd88ea5765309a1d7f04f0e24a8e176e"),
        ("65704c0722165a7bdedad3f3f61258b2f95470f6", "6209dd85224a1cc8cb79acad5fdd97c69c7c21a4f4564631b0b60bb8685f14cd"),
        ("6bac8b93b6f97ddd8a1f86fecfa6431b9ffeb9fb", "a78d2be99679c3af3305b09690192bde0dd16d80631490d37b010e87e5b981a4"),
        ("743312cafb58176af57b89098d94dca1c60f8d1e", "2e7827d0afe2043c6f044bb3ba19b76e3854d6e9d5f0615ed37b21b680c77347"),
    ],
}

# erupt_flee.js: XOR-obfuscated 7z 容器 (sync payload 格式)
# 7z 密码固定, mx=5 重压缩可精确匹配大小
# 种子字符串在 dylib 内各自出现 2 次 (字符串常量被内联到两处), 必须全部替换,
# 否则回编译产物里会残留一份旧种子明文
ERUPT_FLEE = {
    "filename": "erupt_flee.js",
    "orig_size": 573393,
    "dylib_deploy_offs": [0xE5F60, 0x22E48C],
    "dylib_report_offs": [0xE5F81, 0x22E4AD],
    "sevenz_password": "c73dfcfd60a0c7ebcc03352d433349bc",
    "sevenz_mx": 5,
    "xor_key": 0x1234567800ABCDEF,
    "magic_lo": 0xA000900010804,
    "magic_hi": 0x9812000B0F0D0C,
    "sevenzip_paths": [
        r"C:\Program Files\7-Zip\7z.exe",
        "7z",
    ],
}


def generate_random_seed() -> str:
    """随机生成 32 位十六进制种子"""
    return secrets.token_hex(16)


def try_compress(data: bytes, target_size: int):
    """尝试用各种 preset/check 压缩 data，返回匹配 target_size 的 (preset, check, compressed) 或 None"""
    for preset in [6, 7]:
        for check in [lzma.CHECK_SHA256, lzma.CHECK_CRC64]:
            try:
                filters = [{'id': lzma.FILTER_LZMA2, 'preset': preset}]
                compressed = lzma.compress(data, format=lzma.FORMAT_XZ, check=check, filters=filters)
                if len(compressed) == target_size:
                    return (preset, check, compressed)
            except Exception:
                pass
    return None


def find_7z():
    """查找 7z 可执行文件"""
    for p in ERUPT_FLEE["sevenzip_paths"]:
        if os.path.sep in p and os.path.exists(p):
            return p
        if os.path.sep not in p:
            return p
    return None


def process_erupt_flee(new_deploy, new_report):
    """回编译 erupt_flee.js (decrypt_sync_payloads.py 的逆操作):
    XOR 反混淆 → 7z 解密 → 改种子 → 7z 加密 → XOR 混淆
    """
    import subprocess, tempfile, shutil as _shutil

    sevenzip = find_7z()
    if sevenzip is None:
        print("  警告: 找不到 7z, 跳过 erupt_flee.js")
        return False

    cfg = ERUPT_FLEE
    input_path = os.path.join(JS_DIR, cfg["filename"])
    sync_dir = os.path.join(RESULT_DIR, "sync")
    os.makedirs(sync_dir, exist_ok=True)
    output_path = os.path.join(sync_dir, cfg["filename"])
    raw = open(input_path, 'rb').read()

    xor_key = cfg["xor_key"]
    SEVENZ_MAGIC = 0x4001C27AFBC7A37

    # Step 1: XOR 反混淆 → 合法 7z (decrypt_sync_payloads.py 的 fix_header 逻辑)
    v9 = bytearray(raw[:32])
    data_offset = struct.unpack_from('<Q', v9, 0)[0] ^ xor_key
    data_length = struct.unpack_from('<Q', v9, 8)[0] ^ xor_key
    struct.pack_into('<Q', v9, 0, SEVENZ_MAGIC)
    struct.pack_into('<Q', v9, 12, data_offset)
    struct.pack_into('<Q', v9, 20, data_length)
    payload = bytes(raw[32 + data_offset: 32 + data_offset + data_length])
    struct.pack_into('<I', v9, 28, zlib.crc32(payload) & 0xFFFFFFFF)
    struct.pack_into('<I', v9, 8, zlib.crc32(bytes(v9[12:32])) & 0xFFFFFFFF)
    sevenz_data = bytes(v9) + raw[32:]

    tmpdir = tempfile.mkdtemp()
    try:
        # Step 2: 7z 解密 → 提取 dylib
        sevenz_path = os.path.join(tmpdir, 'orig.7z')
        with open(sevenz_path, 'wb') as f:
            f.write(sevenz_data)
        subprocess.run([sevenzip, 'x', f'-p{cfg["sevenz_password"]}', f'-o{tmpdir}',
                        sevenz_path, '-y'], capture_output=True, check=True)

        dylib_path = os.path.join(tmpdir, 'tmp.dylib')
        dylib = bytearray(open(dylib_path, 'rb').read())

        # Step 3: 修改种子 (每个种子在 dylib 内出现多处, 全部替换)
        for off in cfg["dylib_deploy_offs"]:
            dylib[off:off + SEED_LENGTH] = new_deploy.encode()
        for off in cfg["dylib_report_offs"]:
            dylib[off:off + SEED_LENGTH] = new_report.encode()
        with open(dylib_path, 'wb') as f:
            f.write(dylib)

        # Step 4: 7z 加密 (mx=5, 同密码)
        new_7z_path = os.path.join(tmpdir, 'new.7z')
        subprocess.run([sevenzip, 'a', f'-mx={cfg["sevenz_mx"]}',
                        f'-p{cfg["sevenz_password"]}', '-mhe=on', new_7z_path, dylib_path],
                       capture_output=True, check=True)
        new_7z = open(new_7z_path, 'rb').read()

        # Step 5: XOR 混淆新 7z 的 SignatureHeader (fix_header 的逆操作)
        new_data_offset = struct.unpack_from('<Q', new_7z, 12)[0]
        new_data_length = struct.unpack_from('<Q', new_7z, 20)[0]
        enc_offset = new_data_offset ^ xor_key
        enc_length = new_data_length ^ xor_key

        obfuscated = bytearray(32)
        struct.pack_into('<Q', obfuscated, 0, enc_offset)
        struct.pack_into('<Q', obfuscated, 8, enc_length)
        struct.pack_into('<Q', obfuscated, 16, cfg["magic_lo"])
        struct.pack_into('<Q', obfuscated, 24, cfg["magic_hi"])

        final = bytes(obfuscated) + new_7z[32:]
        with open(output_path, 'wb') as f:
            f.write(final)

        print(f'  ✓ result/sync/{cfg["filename"]} ({len(final)}B)')
        return True
    finally:
        _shutil.rmtree(tmpdir)


def process_file(hash_name, key_hex, group_info, new_deploy, new_report, matched_preset, matched_check):
    """对单个 .min.js 文件: 解密 → 解压 → 写入新种子 → 压缩 → 加密 → 写出到 result/"""
    input_path = os.path.join(JS_DIR, hash_name + ".min.js")
    output_path = os.path.join(RESULT_DIR, hash_name + ".min.js")

    raw = open(input_path, 'rb').read()
    key = bytes.fromhex(key_hex)

    # 解密
    cipher = ChaCha20.new(key=key, nonce=NONCE)
    decrypted = cipher.decrypt(raw)

    # 解压
    container = bytearray(lzma.decompress(decrypted[8:], format=lzma.FORMAT_XZ))

    # 修改种子
    container[group_info["deploy_off"]:group_info["deploy_off"] + SEED_LENGTH] = new_deploy.encode()
    container[group_info["report_off"]:group_info["report_off"] + SEED_LENGTH] = new_report.encode()

    # 压缩
    filters = [{'id': lzma.FILTER_LZMA2, 'preset': matched_preset}]
    new_lzma = lzma.compress(bytes(container), format=lzma.FORMAT_XZ, check=matched_check, filters=filters)
    assert len(new_lzma) == group_info["target_xz"], \
        f'{hash_name[:8]}: XZ size mismatch {len(new_lzma)} != {group_info["target_xz"]}'

    # 组装 + 加密
    new_decrypted = struct.pack('<II', 0x0BEDF00D, len(container)) + new_lzma
    cipher2 = ChaCha20.new(key=key, nonce=NONCE)
    new_encrypted = cipher2.encrypt(new_decrypted)
    assert len(new_encrypted) == len(raw), \
        f'{hash_name[:8]}: final size mismatch {len(new_encrypted)} != {len(raw)}'

    # 写出
    with open(output_path, 'wb') as f:
        f.write(new_encrypted)

    # 验证
    cipher3 = ChaCha20.new(key=key, nonce=NONCE)
    v_dec = cipher3.decrypt(new_encrypted)
    v_data = lzma.decompress(v_dec[8:], format=lzma.FORMAT_XZ)
    v_deploy = bytes(v_data[group_info["deploy_off"]:group_info["deploy_off"] + SEED_LENGTH]).decode()
    v_report = bytes(v_data[group_info["report_off"]:group_info["report_off"] + SEED_LENGTH]).decode()
    assert v_deploy == new_deploy and v_report == new_report, f'{hash_name[:8]}: seed verification failed'

    return True


def main():
    parser = argparse.ArgumentParser(description="批量修改 DGA 种子并回编译所有 min.js，同时生成新域名列表")
    parser.add_argument("-n", "--count", type=int, default=512,
                        help="每个种子生成多少个域名（默认 512，与 _generateDomainsLocked 一致）")
    parser.add_argument("-o", "--out", default="dga_domains_new.txt",
                        help="域名列表输出文件（默认 dga_domains_new.txt）")
    parser.add_argument("--tld", default=None,
                        help="指定生成域名必须命中的后缀（不带点号，如 cfd / online / icu，"
                             "大小写不敏感）。种子仍然随机生成，但要求 deployment 和 reporting "
                             "两个种子各自生成的前 --tld-count 个域名中都至少命中一次该后缀，"
                             "两个条件同时成立才通过；否则重新生成一组种子再试。"
                             "不填则不做后缀过滤（原有行为）。"
                             "例: --tld cfd 表示要求生成出 .cfd 后缀的域名")
    parser.add_argument("--tld-count", type=int, default=3,
                        help="配合 --tld 使用：检查每个种子生成的前多少个域名（默认 3）")
    parser.add_argument("--deploy-seed", default=None,
                        help="固定 deployment 种子（32 位十六进制字符串）。"
                             "与 --report-seed 必须同时提供；提供后跳过随机搜索，直接验证给定种子。")
    parser.add_argument("--report-seed", default=None,
                        help="固定 reporting 种子（32 位十六进制字符串）。"
                             "与 --deploy-seed 必须同时提供；提供后跳过随机搜索，直接验证给定种子。")
    args = parser.parse_args()

    # 校验固定种子参数
    fixed_seeds = (args.deploy_seed is not None, args.report_seed is not None)
    if fixed_seeds != (False, False) and fixed_seeds != (True, True):
        print("错误: --deploy-seed 和 --report-seed 必须同时提供，或都不提供")
        sys.exit(1)
    if args.deploy_seed is not None:
        if len(args.deploy_seed) != SEED_LENGTH or not all(c in "0123456789abcdefABCDEF" for c in args.deploy_seed):
            print(f"错误: --deploy-seed 必须是 {SEED_LENGTH} 位十六进制字符串")
            sys.exit(1)
        if len(args.report_seed) != SEED_LENGTH or not all(c in "0123456789abcdefABCDEF" for c in args.report_seed):
            print(f"错误: --report-seed 必须是 {SEED_LENGTH} 位十六进制字符串")
            sys.exit(1)

    if args.tld and args.tld.lstrip(".").lower() not in {t.lstrip(".") for t in TLDS}:
        print(f'警告: --tld "{args.tld}" 不在算法可能生成的后缀列表 {TLDS} 中，将永远无法命中，'
              f'请检查拼写（不需要带点号，如 --tld cfd）')
        sys.exit(1)

    # ============================================================
    # Step 1: 从 js/ 中加载两个组的模板容器（用每组的第一个文件解密解压得到）
    # ============================================================
    print("加载模板容器...")

    def load_template(group):
        """用组内第一个文件解密解压得到模板容器"""
        hash_name, key_hex = group["files"][0]
        path = os.path.join(JS_DIR, hash_name + ".min.js")
        raw = open(path, 'rb').read()
        key = bytes.fromhex(key_hex)
        cipher = ChaCha20.new(key=key, nonce=NONCE)
        decrypted = cipher.decrypt(raw)
        container = bytearray(lzma.decompress(decrypted[8:], format=lzma.FORMAT_XZ))
        assert len(container) == group["container_size"], \
            f'template size mismatch: {len(container)} != {group["container_size"]}'
        return container

    templates = {}
    for name, info in [("Group A", GROUP_A), ("Group B", GROUP_B)]:
        container = load_template(info)
        orig_deploy = bytes(container[info["deploy_off"]:info["deploy_off"] + SEED_LENGTH]).decode()
        orig_report = bytes(container[info["report_off"]:info["report_off"] + SEED_LENGTH]).decode()
        print(f'  {name}: {len(container)}B, deploy={orig_deploy}, report={orig_report}')
        templates[name] = {"container": container, "info": info}

    # ============================================================
    # Step 2: 获取 / 搜索同时满足两组的新种子
    # ============================================================

    def verify_seeds(deploy_seed, report_seed):
        """验证给定种子是否通过 TLD 过滤 + 两组 XZ 压缩大小匹配。
        返回 (result_a, result_b) 如果通过，返回 None 如果失败。"""
        # TLD 过滤
        if args.tld and not (
            seed_matches_tld(deploy_seed, args.tld_count, args.tld)
            and seed_matches_tld(report_seed, args.tld_count, args.tld)
        ):
            return None

        # Group A
        test_a = bytearray(templates["Group A"]["container"])
        test_a[GROUP_A["deploy_off"]:GROUP_A["deploy_off"] + SEED_LENGTH] = deploy_seed.encode()
        test_a[GROUP_A["report_off"]:GROUP_A["report_off"] + SEED_LENGTH] = report_seed.encode()
        result_a = try_compress(bytes(test_a), GROUP_A["target_xz"])
        if result_a is None:
            return None

        # Group B
        test_b = bytearray(templates["Group B"]["container"])
        test_b[GROUP_B["deploy_off"]:GROUP_B["deploy_off"] + SEED_LENGTH] = deploy_seed.encode()
        test_b[GROUP_B["report_off"]:GROUP_B["report_off"] + SEED_LENGTH] = report_seed.encode()
        result_b = try_compress(bytes(test_b), GROUP_B["target_xz"])
        if result_b is None:
            return None

        return (result_a, result_b)

    new_deployment_seed = None
    new_reporting_seed = None
    matched_preset_a = None
    matched_check_a = None
    matched_preset_b = None
    matched_check_b = None

    if args.deploy_seed is not None:
        # --- 固定种子模式：直接验证用户提供的种子 ---
        deploy_seed_lower = args.deploy_seed.lower()
        report_seed_lower = args.report_seed.lower()
        print(f'\n验证固定种子...')
        print(f'  deployment: {deploy_seed_lower}')
        print(f'  reporting:  {report_seed_lower}')
        print(f'  Group A target={GROUP_A["target_xz"]}B, Group B target={GROUP_B["target_xz"]}B')
        if args.tld:
            print(f'  附加条件: deployment 和 reporting 两个种子各自的前 {args.tld_count} 个域名都需命中 .{args.tld.lstrip(".").lower()}')

        result = verify_seeds(deploy_seed_lower, report_seed_lower)
        if result is None:
            print("错误: 提供的种子不满足压缩大小匹配")
            if args.tld:
                print("  (也可能是 TLD 后缀过滤未通过)")
            sys.exit(1)
        new_deployment_seed = deploy_seed_lower
        new_reporting_seed = report_seed_lower
        matched_preset_a, matched_check_a, _ = result[0]
        matched_preset_b, matched_check_b, _ = result[1]
        print(f'  ✓ 验证通过')
        print(f'  Group A: preset={matched_preset_a}, check={matched_check_a}')
        print(f'  Group B: preset={matched_preset_b}, check={matched_check_b}')
    else:
        # --- 随机搜索模式（原有逻辑）---
        print(f'\n搜索合适的种子 (Group A target={GROUP_A["target_xz"]}B, Group B target={GROUP_B["target_xz"]}B)...')
        if args.tld:
            print(f'  附加条件: deployment 和 reporting 两个种子各自的前 {args.tld_count} 个域名都需命中 .{args.tld.lstrip(".").lower()}')

        for attempt in range(1, 20001):
            candidate_deploy = generate_random_seed()
            candidate_report = generate_random_seed()

            result = verify_seeds(candidate_deploy, candidate_report)
            if result is None:
                if attempt % 500 == 0:
                    print(f'  已尝试 {attempt} 次...')
                continue

            new_deployment_seed = candidate_deploy
            new_reporting_seed = candidate_report
            matched_preset_a, matched_check_a, _ = result[0]
            matched_preset_b, matched_check_b, _ = result[1]
            print(f'  找到! 尝试次数: {attempt}')
            print(f'  Group A: preset={matched_preset_a}, check={matched_check_a}')
            print(f'  Group B: preset={matched_preset_b}, check={matched_check_b}')
            break

        if new_deployment_seed is None:
            print(f'错误: 在 20000 次尝试内未找到同时满足两组的种子组合')
            print(f'请重新运行脚本再试一次')
            sys.exit(1)

    # ============================================================
    # Step 3: 批量处理所有文件
    # ============================================================
    print(f'\n{"=" * 60}')
    print(f'批量处理 {len(GROUP_A["files"]) + len(GROUP_B["files"])} 个文件 (js/ → result/)...')
    print(f'{"=" * 60}')

    os.makedirs(RESULT_DIR, exist_ok=True)
    total = 0
    for hash_name, key_hex in GROUP_A["files"]:
        ok = process_file(hash_name, key_hex, GROUP_A,
                          new_deployment_seed, new_reporting_seed,
                          matched_preset_a, matched_check_a)
        if ok:
            total += 1
            print(f'  ✓ result/{hash_name[:8]}.min.js')

    for hash_name, key_hex in GROUP_B["files"]:
        ok = process_file(hash_name, key_hex, GROUP_B,
                          new_deployment_seed, new_reporting_seed,
                          matched_preset_b, matched_check_b)
        if ok:
            total += 1
            print(f'  ✓ result/{hash_name[:8]}.min.js')

    print(f'\n全部 ChaCha20 文件完成: {total}/{len(GROUP_A["files"]) + len(GROUP_B["files"])} 个')

    # ============================================================
    # Step 3.5: 处理 erupt_flee.js
    # ============================================================
    print(f'\n处理 erupt_flee.js (XOR + 7z 格式)...')
    if process_erupt_flee(new_deployment_seed, new_reporting_seed):
        total += 1

    print(f'\n全部完成: {total} 个文件')

    # ============================================================
    # Step 4: 生成 DGA 域名列表
    # ============================================================
    print(f'\n生成 DGA 域名列表 (每个池 {args.count} 个)...')

    pools = [
        ("deployment", new_deployment_seed),
        ("reporting", new_reporting_seed),
    ]

    lines = []
    for name, seed in pools:
        lines.append(f"# pool={name} seed={seed}")
        domains = generate_domains(seed, args.count)
        lines.extend(domains)

    domain_out_path = os.path.join(ROOT, args.out)
    with open(domain_out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    domain_count = sum(1 for line in lines if not line.startswith("#"))
    print(f'已写入 {domain_count} 个域名到 {args.out}')

    # ============================================================
    # 最终输出
    # ============================================================
    print(f'\n{"=" * 60}')
    print(f'完成! 新 DGA 种子:')
    print(f'{"=" * 60}')
    print(f'  "deployment": "{new_deployment_seed}"')
    print(f'  "reporting":  "{new_reporting_seed}"')
    print(f'')
    print(f'输入目录: js/')
    print(f'输出目录: result/ ({total} 个文件)')
    print(f'域名列表: {args.out}')
    print(f'所有文件字节大小与原文件完全一致 ✓')


if __name__ == '__main__':
    main()
