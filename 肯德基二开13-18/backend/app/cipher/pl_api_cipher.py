#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
pl_api_cipher.py
功能: /api/user/* 与 /link/config/list 接口加解密工具类（合并自
      decrypt_api_user_har.py + encrypt_api_user_payload.py）
来源: ios-coruna-new 项目分析工具，算法由 IDA 逆向
      analysis/decrypted/sync/extracted/erupt_flee.js/payload.dylib 得出
================================================================================

涉及接口（C2 域名 f1g59ld6aup2wbqb-gm.cc）:
    POST /link/config/list
    GET  /api/user/query
    POST /api/user/get
    POST /api/user/avatar/put
    POST /api/user/avatar/set

算法总览（详见 analysis/api_user_encryption/README.md 的完整逆向过程）：
    1. 二进制里有一个自定义的"伪随机数生成器"（下面类里叫 ObfuscatedPRNG），
       固定种子 0，跑出 16 字节输出；
    2. 每个字节做 (b % 94) + 33，映射到可打印 ASCII 0x21~0x7E，
       得到一个 16 字节的固定"主密钥字符串" MASTER_KEY = b'7@Lb"`W5_7gXN;68'；
    3. 每次请求的真正密码 = MASTER_KEY + 这次请求/响应 HTTP 头里的 timestamp 值
       （字符串直接拼接，没有分隔符）；
    4. 对密码做 SHA256，得到 32 字节 AES key；
    5. HTTP body = Base64( AES-256-ECB-PKCS7( timestamp字符串 + JSON明文, key ) )
       即：真正的 JSON 前面还粘着一段 timestamp 的 ASCII 字符，解密后要先切掉。

用法:
    from pl_api_cipher import PLApiCipher
    cipher = PLApiCipher()

    # 解密服务器返回的 body（body 是 base64 文本，timestamp 来自响应头 Timestamp）
    plaintext_json = cipher.decrypt(body_b64, timestamp="1783572955202")

    # 加密自己构造的 JSON，生成可以发给服务器的 body（timestamp 建议用当前13位毫秒时间戳）
    body_b64 = cipher.encrypt({"channel": "xxx"}, timestamp="1783572952355")

也可以直接跑本文件做一次自检（用文档里验证过的真实抓包样例回归测试）：
    python pl_api_cipher.py

依赖:
    pip install pycryptodome
"""
import base64
import hashlib
import json
from Crypto.Cipher import AES


# ============================================================================
# 第一部分：还原成明文的“伪随机数生成器”
#
# 原始反编译代码里全是 v12/v9/x9/w13 这种寄存器名字，看不出在干什么。
# 这里按算法的“角色”重新命名，并且拆成有名字的小函数，每一步写清楚做什么、为什么。
#
# 整体其实是一个简化版的 ChaCha/Salsa 风格流密码构造：
#   - 先用一个 32 字节的“初始状态”（8 个 32 位字）
#   - 如果给了种子，先用种子把状态搅一遍（线性同余式的变形）
#   - 再做 12 轮“混合”：每轮对状态做 S-box 替换 + 循环移位 + 异或，
#     其中第 6 轮和第 10 轮还会额外加一次特殊扰动
#   - 最后把状态的前后两半异或、再过一次 S-box，得到 16 字节输出
#
# 这套算法在样本里被复用了两次：
#   - 种子 2814632405 时，用于派生 sync/daily.html 的 7z 解压密码
#   - 种子 0 时，用于派生本文件描述的 /api/user/* 接口的固定密钥
# ============================================================================

# 初始状态的前 16 字节 / 后 16 字节（等价于原来的 xmmword_40470 / xmmword_40480）
_INITIAL_STATE_LOW = bytes([
    0xf2, 0xe6, 0x1e, 0x58, 0x3b, 0x65, 0x75, 0x3a,
    0xf0, 0x5b, 0x8f, 0x6e, 0xc6, 0x5a, 0x68, 0x1f,
])
_INITIAL_STATE_HIGH = bytes([
    0xcc, 0x6f, 0x93, 0xd2, 0x0c, 0xca, 0x91, 0x53,
    0xed, 0x13, 0x13, 0x3c, 0x6c, 0x29, 0x15, 0x65,
])

# 混淆用的 S-box（256 字节查找表，和 AES 的 S-box 恰好长得很像但不是同一张表，
# 只是借用了类似 AES S-box 的"扩散性质"，纯粹是混淆用途，和 AES 算法本身无关）
_SBOX = bytes([
    0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
    0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
    0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
    0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
    0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
    0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
    0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
    0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
    0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
    0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
    0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
    0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
    0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
    0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
    0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
    0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
])

# 12 轮混合过程里用到的几个固定“扰动常数”
_ROUND_COUNT = 12
_MIX_MULTIPLIER = 0xAC534878DC48202A   # 每轮用来产生 mix 值的乘数
_SEED_MIX_CONST = 0x581EE6F2           # 用种子搅拌初始状态时的固定值
_ROUND6_XOR_A = 0x7BD6C6C8             # 第 6 轮（下标5）额外异或的常数
_ROUND6_XOR_B = 0x5ECAF26A             # 第 6 轮（下标5）额外异或的常数
_ROUND10_XOR = 0xDEADBEEF              # 第 10 轮（下标9）额外异或的常数

_WORDS_IN_STATE = 8   # 状态一共 8 个 32位字（32字节 / 4）


def _mask32(x):
    """只保留低 32 位，模拟 C 里 unsigned int 的自动截断。"""
    return x & 0xFFFFFFFF


def _rotate_right_32(value, bits):
    """32 位循环右移（ARM 的 ROR 指令）。"""
    bits &= 31
    value = _mask32(value)
    if bits == 0:
        return value
    return _mask32((value >> bits) | (value << (32 - bits)))


def _read_word(state, word_index):
    """从状态数组里按小端读出第 word_index 个 32 位字。"""
    offset = word_index * 4
    return int.from_bytes(state[offset:offset + 4], 'little')


def _write_word(state, word_index, value):
    """把 32 位值按小端写回状态数组的第 word_index 个位置。"""
    offset = word_index * 4
    state[offset:offset + 4] = _mask32(value).to_bytes(4, 'little')


def _stir_state_with_seed(state, seed):
    """
    用种子搅拌初始状态（仅当 seed != 0 时执行）。

    等价于原代码里那段“线性同余 + 循环移位”的初始化循环：
    从状态的第 2 个字开始，每个字都基于种子、上一个字、以及一个固定的
    移位量重新计算一次，一共处理 8 个字（循环变量从 -35 每次 +5，跑到 0 为止，
    正好是 8 步：-35,-30,-25,-20,-15,-10,-5,0）。
    """
    if seed == 0:
        return

    seed = seed & 0xFFFFFFFF
    prev_word = _SEED_MIX_CONST
    accumulator = seed
    step = -35
    word_index = 1

    while True:
        shift_amount = _mask32(0xFFFFFFDA - _mask32(step))
        rotated_seed = _rotate_right_32(seed, shift_amount)
        new_word = _mask32(accumulator + _mask32(rotated_seed ^ prev_word))
        _write_word(state, word_index - 1, new_word)

        if step == 0:
            break

        prev_word = _read_word(state, word_index)
        word_index += 1
        step += 5
        accumulator = _mask32(accumulator + seed)


def _sbox_substitute_word(state, word_index):
    """对状态里第 word_index 个字的 4 个字节分别做一次 S-box 替换。"""
    offset = word_index * 4
    for i in range(4):
        state[offset + i] = _SBOX[state[offset + i]]


def _mix_one_round(state, round_mix_value):
    """
    12 轮混合里的“一轮”，对状态的 8 个字依次做：
      1. S-box 字节替换
      2. 用相邻字的值做循环移位
      3. 和这一轮的 mix 值异或相加
      4. 奇数下标的字额外再和前一个字做一次移位异或
    这是整套算法“打乱状态”的核心步骤，多轮之后输出就和输入种子/初始状态
    看不出直接关系了（典型的流密码/哈希设计思路）。
    """
    for word_index in range(_WORDS_IN_STATE):
        _sbox_substitute_word(state, word_index)

        next_index = (word_index + 1) & (_WORDS_IN_STATE - 1)
        neighbor = _read_word(state, next_index)
        current = _read_word(state, word_index)
        rotated = _rotate_right_32(current, _mask32(-neighbor))
        _write_word(state, word_index, rotated)

        far_neighbor_index = (word_index + 3) & (_WORDS_IN_STATE - 1)
        far_neighbor = _read_word(state, far_neighbor_index)
        mixed = _mask32(rotated ^ _rotate_right_32(far_neighbor, 13))
        mixed = _mask32(mixed + round_mix_value)
        _write_word(state, word_index, mixed)

        if word_index & 1:
            prev_index = _mask32(word_index - 1) & (_WORDS_IN_STATE - 1)
            prev_value = _read_word(state, prev_index)
            shift = mixed & 0xF
            rotated_prev = _rotate_right_32(prev_value, _mask32(-shift))
            _write_word(state, word_index, _mask32(rotated_prev ^ mixed))


def _apply_special_round_perturbation(state, round_index):
    """
    第 6 轮（round_index == 5）和第 10 轮（round_index == 9）之后，
    原代码里各有一段“额外再扰动一次”的逻辑，直接照搬语义即可，
    不需要深究每一步的密码学含义（这本来就是混淆用的自定义算法，不是标准算法）。
    """
    if round_index == 9:
        word7 = _read_word(state, 7)
        word3 = _read_word(state, 3)
        word4 = _read_word(state, 4)
        word0 = _read_word(state, 0)
        _write_word(state, 0, _mask32(word7 ^ _rotate_right_32(word0, 25)))
        _write_word(state, 3, _mask32(word3 + _mask32(word4 ^ _ROUND10_XOR)))
    elif round_index == 5:
        _write_word(state, 2, _mask32(_read_word(state, 2) ^ _ROUND6_XOR_A))
        _write_word(state, 5, _mask32(_read_word(state, 5) ^ _ROUND6_XOR_B))


def _finalize_output(state):
    """
    12 轮混合结束后，把状态“前半 4 个字”和“后半 4 个字”按位异或，
    再对每个输出字节做一次 (下标 + 异或结果字节) 过 S-box，得到最终 16 字节输出。
    """
    folded = bytearray(16)
    for i in range(4):
        _write_word(folded, i, _read_word(state, i) ^ _read_word(state, i + 4))

    output = bytearray(16)
    for i in range(16):
        output[i] = _SBOX[_mask32(i + folded[i]) & 0xFF]
    return bytes(output)


class ObfuscatedPRNG:
    """
    还原自样本二进制里的自定义“伪随机数生成器”（原函数名 sub_D3FE8 / sub_394DC，
    两处调用的是同一份代码，只是种子不同）。

    用法：
        ObfuscatedPRNG.generate(seed) -> 16 字节 bytes
    """

    @staticmethod
    def generate(seed: int) -> bytes:
        state = bytearray(_INITIAL_STATE_LOW + _INITIAL_STATE_HIGH)  # 32 字节初始状态
        _stir_state_with_seed(state, seed)

        for round_index in range(_ROUND_COUNT):
            round_number = round_index + 1
            mix_value = _mask32((round_number * _MIX_MULTIPLIER) >> 16)
            _mix_one_round(state, mix_value)
            _apply_special_round_perturbation(state, round_index)

        return _finalize_output(state)


def derive_printable_key_from_prng(seed: int) -> bytes:
    """
    把 PRNG 的 16 字节原始输出，映射成 16 字节“可打印 ASCII 密钥字符串”。
    对应原代码 sub_D3EB0 / sub_39396C 的最后一步：
        key[i] = (raw[i] % 94) + 33      # 94 个可打印字符 0x21('!') ~ 0x7E('~')
    """
    raw = ObfuscatedPRNG.generate(seed)
    return bytes((byte_value % 94) + 33 for byte_value in raw)


# ============================================================================
# 第二部分：/api/user/* 与 /link/config/list 接口加解密
# ============================================================================

# 本接口族使用的固定种子是 0（sync/daily.html 用的是种子 2814632405，两者不通用）
_API_USER_PRNG_SEED = 0

# 明文里，真正 JSON 前面粘着的 timestamp 字符串固定是 13 位（13 位毫秒时间戳）
_TIMESTAMP_PREFIX_LENGTH = 13

# SHA256 之前，password 的 UTF8 字节最多截取多少字节
# （对应原代码 getCString:maxLength:33，缓冲区33字节包含结尾 NUL，故最多32个字符）
_PASSWORD_MAX_BYTES = 32


class PLApiCipher:
    """
    /api/user/query、/api/user/get、/api/user/avatar/put、/api/user/avatar/set、
    /link/config/list 这几个接口的请求体/响应体加解密工具类。

    算法（详见 README.md）：
        1. master_key = 固定16字节字符串，由 ObfuscatedPRNG(seed=0) 派生，值为 b'7@Lb"`W5_7gXN;68'
        2. password   = master_key + timestamp（HTTP 头 Timestamp 的值，字符串拼接）
        3. aes_key    = SHA256(password)                      # 32 字节
        4. 明文        = timestamp字符串 + JSON文本
        5. HTTP body  = Base64( AES-256-ECB-PKCS7(明文, aes_key) )

    用法：
        cipher = PLApiCipher()
        data = cipher.decrypt(body_b64, timestamp)      # -> bytes（JSON原始字节）
        body_b64 = cipher.encrypt(json_obj_or_bytes, timestamp)  # -> str（base64文本）
    """

    def __init__(self):
        self.master_key: bytes = derive_printable_key_from_prng(_API_USER_PRNG_SEED)

    # ---- 内部工具 ----

    def _derive_aes_key(self, timestamp) -> bytes:
        password = self.master_key.decode('latin1') + str(timestamp)
        password_bytes = password.encode('utf-8')[:_PASSWORD_MAX_BYTES]
        return hashlib.sha256(password_bytes).digest()

    @staticmethod
    def _strip_pkcs7(data: bytes) -> bytes:
        if not data:
            return data
        pad_len = data[-1]
        if 1 <= pad_len <= 16 and data[-pad_len:] == bytes([pad_len]) * pad_len:
            return data[:-pad_len]
        return data

    @staticmethod
    def _add_pkcs7(data: bytes) -> bytes:
        pad_len = 16 - (len(data) % 16)
        return data + bytes([pad_len]) * pad_len

    # ---- 对外接口 ----

    def decrypt(self, body_b64: str, timestamp) -> bytes:
        """
        解密请求体或响应体。
        :param body_b64: HTTP body 原文（base64 字符串）
        :param timestamp: 同一条请求/响应的 HTTP 头 "timestamp"/"Timestamp" 的值
        :return: 去掉 timestamp 前缀之后的真正 JSON 原始字节
        """
        aes_key = self._derive_aes_key(timestamp)
        ciphertext = base64.b64decode(body_b64)
        plaintext = AES.new(aes_key, AES.MODE_ECB).decrypt(ciphertext)
        plaintext = self._strip_pkcs7(plaintext)
        return plaintext[_TIMESTAMP_PREFIX_LENGTH:]

    def decrypt_json(self, body_b64: str, timestamp):
        """解密并直接解析为 JSON 对象（若不是合法 JSON 则返回原始字符串）。"""
        raw = self.decrypt(body_b64, timestamp)
        text = raw.decode('utf-8', 'replace')
        try:
            return json.loads(text)
        except (json.JSONDecodeError, ValueError):
            return text

    def encrypt(self, payload, timestamp) -> str:
        """
        加密 JSON 数据，生成可以直接放进 HTTP body 的密文。
        :param payload: dict/list（会被序列化为紧凑 JSON）或 已经是 JSON 文本的 str/bytes
        :param timestamp: 要放进 HTTP 头 "timestamp" 的值，需与加密时用的值一致
        :return: base64 字符串
        """
        if isinstance(payload, (dict, list, type(None))):
            json_bytes = json.dumps(payload, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
        elif isinstance(payload, str):
            json_bytes = payload.encode('utf-8')
        else:
            json_bytes = bytes(payload)

        aes_key = self._derive_aes_key(timestamp)
        plaintext = str(timestamp).encode('utf-8') + json_bytes
        plaintext = self._add_pkcs7(plaintext)
        ciphertext = AES.new(aes_key, AES.MODE_ECB).encrypt(plaintext)
        return base64.b64encode(ciphertext).decode('ascii')


# ============================================================================
# 第三部分：给后端直接用的两个函数
#
# 如果你只是想在后端接口里"拿到密文和 timestamp，返回明文"，不需要关心上面
# PRNG/AES 是怎么实现的，直接用这两个函数就够了：
#
#     from pl_api_cipher import decrypt, encrypt
#
#     data = decrypt(body_b64, timestamp)   # 返回 dict/list（JSON解析后）或 str
#     body_b64 = encrypt({"foo": "bar"}, timestamp)   # 返回 base64 字符串
#
# 不需要 new 任何对象、不需要管密钥怎么来的。
# ============================================================================

_shared_cipher = None


def _get_shared_cipher() -> "PLApiCipher":
    global _shared_cipher
    if _shared_cipher is None:
        _shared_cipher = PLApiCipher()
    return _shared_cipher


def decrypt(body_b64: str, timestamp):
    """
    解密一条 /api/user/* 或 /link/config/list 的请求体/响应体。

    :param body_b64: HTTP body 原文，一段 base64 字符串（前端/客户端发来的样子）
    :param timestamp: 同一条请求里 HTTP 头 "timestamp"（或响应头 "Timestamp"）的值，
                       可以传 str 或 int，例如 "1783572952355" 或 1783572952355
    :return: 解密后的 JSON 对象（dict/list），如果内容不是合法 JSON 则返回字符串

    示例：
        result = decrypt(request.body, request.headers["timestamp"])
        # result 就是一个普通的 dict，直接当业务数据用即可
    """
    return _get_shared_cipher().decrypt_json(body_b64, timestamp)


def encrypt(payload, timestamp) -> str:
    """
    加密一份 JSON 数据，生成可以直接放进 HTTP body 返回给客户端的密文。

    :param payload: dict / list（会自动转成 JSON），或者已经是 JSON 文本的字符串
    :param timestamp: 要放进响应头 "Timestamp" 的值，必须和加密时用的值完全一致，
                       否则客户端那边用同样的算法会解不出来
    :return: base64 字符串，可以直接写进 HTTP 响应体

    示例：
        ts = str(int(time.time() * 1000))  # 13位毫秒时间戳
        response.headers["Timestamp"] = ts
        response.body = encrypt({"code": 0, "msg": "success", "data": {}}, ts)
    """
    return _get_shared_cipher().encrypt(payload, timestamp)


# ============================================================================
# 自检：用 README.md 里记录过的真实抓包样例做一次回归测试
# ============================================================================

def _self_test():
    cipher = PLApiCipher()
    print(f"派生出的固定主密钥 master_key = {cipher.master_key!r}")
    assert cipher.master_key == b'7@Lb"`W5_7gXN;68', "PRNG 还原结果与预期不符！"

    # /link/config/list 请求体（HAR entry #1）
    req_body = ("eZMhJJCCmZ2XFVOzzNx/M2UC59fCAxPGp4r+Xy9pJGERT3T4txfpS10LqjFA/zvhGzCYGTkYH2+"
                "0le+5kuicl9y7L8xI2sW3J4mBdyFN9XjuJ7clFRQHfH4mauDOvaW+xwRg+gIdJiBaJ1gaV7pQPNX"
                "Gov/bjI8qcaXmTPI1C0c=")
    req_ts = "1783572952355"
    decrypted = cipher.decrypt_json(req_body, req_ts)
    print("解密 /link/config/list 请求体 ->", decrypted)
    assert decrypted["channel"] == "e57f5207c9f2bacf7907c09ccf25b107"

    # 同一条数据反过来加密，应该得到逐字节相同的密文
    re_encrypted = cipher.encrypt(decrypted, req_ts)
    print("重新加密 ->", re_encrypted)
    assert re_encrypted == req_body, "加密结果与真实抓包不一致！"

    # /link/config/list 响应体（HAR entry #1）
    res_body = ("cxr6tPdnMI3KKCMmJL01GXc7WMq3IzcbTVs5fWRFAhX6UsiEUfkBjAjf1okuhtIZoILmLiGa43Ec"
                "BJgrwWsx3pzaWvG8MAxWt6vq5VIUL58=")
    res_ts = "1783572955202"
    decrypted_res = cipher.decrypt_json(res_body, res_ts)
    print("解密 /link/config/list 响应体 ->", decrypted_res)
    assert decrypted_res == {"code": 0, "msg": "success", "data": {"total": 0, "list": []}}

    # 再验证一遍最简单的 decrypt()/encrypt() 函数（后端直接用的那两个）
    simple_result = decrypt(req_body, req_ts)
    assert simple_result == decrypted
    simple_encrypted = encrypt(simple_result, req_ts)
    assert simple_encrypted == req_body

    print("\n自检全部通过：PRNG 还原、固定密钥、加密、解密均与真实抓包吻合。")


if __name__ == '__main__':
    _self_test()
