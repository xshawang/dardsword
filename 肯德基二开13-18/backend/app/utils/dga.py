"""DGA 域名生成器 — 从 analysis/tools/dga 移植到 backend

复现 PLServerPool 的 DGA 算法（MurmurHash2 + xorshift）：
  - 部署池 (deployment): 拉取下一阶段 payload
  - 回传池 (reporting): 日常 C2 数据上报
  每个种子生成 512 个候选域名，格式: www.<16-24位随机串>.<TLD>
"""
# ============================================================================
# MurmurHash2 (32-bit)
# ============================================================================
_MURMUR_SEED_CONST = 0x9E3779B1
_MURMUR_MULTIPLIER = 0x5BD1E995
_U32_MASK = 0xFFFFFFFF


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


# 字符表
_ALPHABET_WITH_HYPHEN = "abcdefghijklmnopqrstuvwxyz0123456789-"
_ALPHABET_NO_HYPHEN = "abcdefghijklmnopqrstuvwxyz0123456789"

# TLD 表 (15 项, 下标 1 和 9 都是 .net — 原样保留)
TLDS = [
    ".com", ".net", ".org", ".cc", ".so",
    ".online", ".cfd", ".site", ".lol", ".net",
    ".live", ".store", ".app", ".icu", ".info",
]

# 两个硬编码种子
SEEDS = {
    "deployment": "73c6fc149dcfc1bea8cb21b78fff1dfb",   # 部署池
    "reporting": "0da69d45b5fb0e72d28c749aaf67a9c3",    # 回传池
}

# 已验证的真实域名
VERIFIED_DOMAINS = {
    ("deployment", 1): "www.3hwd6aojfa0v4s7ml9fkl.com",
    ("reporting", 3): "www.yrzoz2oxhn8qjypnxw.com",
    ("reporting", 1): "www.uyqf5emoogv8omdq9f06.live",
}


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


def generate_domains(seed: str, count: int = 512) -> list:
    """生成 count 个候选 DGA 域名"""
    seed_base_hash = murmurhash2_32(seed.encode('utf-8'), _MURMUR_SEED_CONST)
    return [_generate_one_domain(seed, i, seed_base_hash) for i in range(count)]
