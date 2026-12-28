#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
repack_daily.py
功能:
  1. 计算 erupt_flee.js 内 dylib 的 SHA256 和大小  (--hash)
  2. 从 daily.html 提取 config.json                (--extract)
  3. 从 config.json 回编译 daily.html              (--build)
  4. 一键自动: 提取 hash → 更新 config → 回编译     (--auto)

背景:
  daily.html 是 sync payload 格式: XOR 混淆头 + 7z AES 加密容器, 内含 config.json。
  config.json 的 core 段记录了 erupt_flee.js 解包后 dylib 的预期 sha256 和 size。
  修改 erupt_flee.js 内种子后 dylib 的 SHA256 会变, 必须同步更新 daily.html,
  否则客户端校验失败: "sha256_mismatch"。

用法:
  # ---- 手动流程 (推荐) ----
  # 1. 计算新 erupt_flee.js 中 dylib 的 SHA256 和大小
  python repack_daily.py --hash

  # 2. 从 daily/daily.html 提取 config.json 到 daily/
  python repack_daily.py --extract

  # 3. 手动编辑 daily/config.json, 把 core.sha256 和 core.size 改成步骤1的值

  # 4. 回编译 → result/sync/daily.html
  python repack_daily.py --build

  # ---- 一键自动流程 ----
  python repack_daily.py --auto

  目录结构:
    daily/               ← 中间工作目录 (config.json 在这里编辑)
    result/sync/         ← 最终输出 (erupt_flee.js + daily.html)
    result/*.min.js      ← ChaCha20 容器输出 (由 repack_dga.py 生成)

算法 (参考 decrypt_sync_payloads.py):
  解包: XOR 反混淆(sub_246FC) → 7z AES 解密(密码=c73dfcfd...) → config.json
  打包: config.json → 7z AES 加密(mx=9, 加密文件头) → XOR 混淆头

依赖:
  - 7-Zip CLI (7z.exe)
"""

import os
import sys
import struct
import zlib
import json
import hashlib
import subprocess
import tempfile
import shutil
import argparse

# ============================================================================
# 常量 (由 IDA 逆向 630c2b42...bin / decrypt_sync_payloads.py 得出)
# ============================================================================

XOR_KEY = 0x1234567800ABCDEF
MAGIC_LO = 0xA000900010804
MAGIC_HI = 0x9812000B0F0D0C
SEVENZ_MAGIC = 0x4001C27AFBC7A37  # "7z\xBC\xAF\x27\x1C" + version 00 04
PASSWORD = "c73dfcfd60a0c7ebcc03352d433349bc"

ROOT = os.path.dirname(os.path.abspath(__file__))
JS_DIR = os.path.join(ROOT, "js")
RESULT_DIR = os.path.join(ROOT, "result")
RESULT_SYNC_DIR = os.path.join(RESULT_DIR, "sync")
DAILY_DIR = os.path.join(ROOT, "daily")  # config.json + daily.html 中间工作目录

SEVENZIP_PATHS = [
    r"C:\Program Files\7-Zip\7z.exe",
    "7z",
]


# ============================================================================
# 工具函数
# ============================================================================

def find_7z():
    for p in SEVENZIP_PATHS:
        if os.path.sep in p and os.path.exists(p):
            return p
        if os.path.sep not in p:
            return p
    return None


def find_header_base(data):
    """扫描文件开头, 定位 32 字节 XOR 混淆头的起始偏移 (magic 校验)"""
    for base in range(0, 8):
        if base + 32 > len(data):
            continue
        magic_lo = struct.unpack_from('<Q', data, base + 16)[0]
        magic_hi = struct.unpack_from('<Q', data, base + 24)[0]
        if magic_lo == MAGIC_LO and magic_hi == MAGIC_HI:
            return base
    return None


def fix_header(data, base):
    """复现 sub_246FC: XOR 反混淆 → 合法 7z SignatureHeader。
    返回 (合法7z数据, data_offset, data_length)
    """
    buf = bytearray(data[base:])
    v9 = bytearray(buf[0:32])

    raw_offset = struct.unpack_from('<Q', v9, 0)[0]
    data_offset = raw_offset ^ XOR_KEY
    raw_length = struct.unpack_from('<Q', v9, 8)[0]
    data_length = raw_length ^ XOR_KEY

    payload_start = 32 + data_offset
    payload_end = payload_start + data_length
    if payload_end > len(buf):
        raise ValueError(
            f"payload 越界: start={payload_start} length={data_length} buf_len={len(buf)}"
        )

    struct.pack_into('<Q', v9, 0, SEVENZ_MAGIC)
    struct.pack_into('<Q', v9, 12, data_offset)
    struct.pack_into('<Q', v9, 20, data_length)

    payload = bytes(buf[payload_start:payload_end])
    struct.pack_into('<I', v9, 28, zlib.crc32(payload) & 0xFFFFFFFF)

    header_crc_region = bytes(v9[12:32])
    struct.pack_into('<I', v9, 8, zlib.crc32(header_crc_region) & 0xFFFFFFFF)

    buf[0:32] = v9
    return bytes(buf), data_offset, data_length


def obfuscate_header(sevenz_data):
    """fix_header 的逆操作: 合法 7z → XOR 混淆头部"""
    new_data_offset = struct.unpack_from('<Q', sevenz_data, 12)[0]
    new_data_length = struct.unpack_from('<Q', sevenz_data, 20)[0]
    enc_offset = new_data_offset ^ XOR_KEY
    enc_length = new_data_length ^ XOR_KEY

    obfuscated = bytearray(32)
    struct.pack_into('<Q', obfuscated, 0, enc_offset)
    struct.pack_into('<Q', obfuscated, 8, enc_length)
    struct.pack_into('<Q', obfuscated, 16, MAGIC_LO)
    struct.pack_into('<Q', obfuscated, 24, MAGIC_HI)

    return bytes(obfuscated) + sevenz_data[32:]


def extract_7z_payload(sync_data):
    """从 sync payload (daily.html / erupt_flee.js) 中解密并提取内容。
    返回 (extracted_bytes, filename) 或 (None, None)
    """
    sevenzip = find_7z()
    if sevenzip is None:
        print("错误: 找不到 7z 可执行文件, 请检查 SEVENZIP_PATHS")
        return None, None

    base = find_header_base(sync_data)
    if base is None:
        print("错误: 未找到 XOR 混淆头 (magic 不匹配)")
        return None, None

    sevenz_data, _, _ = fix_header(sync_data, base)

    tmpdir = tempfile.mkdtemp()
    try:
        sevenz_path = os.path.join(tmpdir, 'payload.7z')
        with open(sevenz_path, 'wb') as f:
            f.write(sevenz_data)

        result = subprocess.run(
            [sevenzip, 'x', f'-p{PASSWORD}', f'-o{tmpdir}', sevenz_path, '-y'],
            capture_output=True, text=True
        )
        if result.returncode != 0:
            print(f"错误: 7z 解压失败")
            if result.stderr:
                print(f"  {result.stderr.strip()}")
            return None, None

        # 容器内固定命名为 tmp.dylib (打包工具产物)
        fname = 'tmp.dylib'
        filepath = os.path.join(tmpdir, fname)
        if not os.path.exists(filepath):
            print(f"错误: 7z 容器中未找到 {fname}")
            return None, None

        content = open(filepath, 'rb').read()
        return content, fname
    finally:
        shutil.rmtree(tmpdir)


# ============================================================================
# 模式 1: --hash  计算 dylib 的 SHA256 和大小
# ============================================================================

def cmd_hash(erupt_flee_path):
    """从 erupt_flee.js 提取 dylib 并打印 SHA256 和大小"""
    if not os.path.exists(erupt_flee_path):
        print(f"错误: 文件不存在: {erupt_flee_path}")
        sys.exit(1)

    raw = open(erupt_flee_path, 'rb').read()
    print(f"文件: {erupt_flee_path} ({len(raw):,} bytes)")

    content, _ = extract_7z_payload(raw)
    if content is None:
        sys.exit(1)

    sha256_hex = hashlib.sha256(content).hexdigest()
    print(f"")
    print(f"  SHA256: {sha256_hex}")
    print(f"  大小:   {len(content):,} bytes")
    print(f"")
    print(f"config.json 中需要填入的值:")
    print(f'  "sha256": "{sha256_hex}"')
    print(f'  "size":   {len(content)}')


# ============================================================================
# 模式 2: --extract  从 daily.html 提取 config.json
# ============================================================================

def cmd_extract(input_path, output_path):
    """从 daily.html 解密并提取 config.json"""
    if not os.path.exists(input_path):
        print(f"错误: 文件不存在: {input_path}")
        sys.exit(1)

    raw = open(input_path, 'rb').read()
    print(f"输入: {input_path} ({len(raw):,} bytes)")

    content, _ = extract_7z_payload(raw)
    if content is None:
        sys.exit(1)

    # 验证是 JSON
    try:
        json.loads(content)
    except json.JSONDecodeError as e:
        print(f"警告: 提取的内容不是合法 JSON: {e}")
        # 仍然写出, 方便排查

    os.makedirs(os.path.dirname(output_path) or '.', exist_ok=True)
    with open(output_path, 'wb') as f:
        f.write(content)

    print(f"输出: {output_path} ({len(content):,} bytes)")

    # 显示当前 core 信息
    try:
        config = json.loads(content)
        core = config.get('core', {})
        print(f"")
        print(f"当前 core 配置:")
        print(f'  url:    {core.get("url", "N/A")}')
        print(f'  sha256: {core.get("sha256", "N/A")}')
        print(f'  size:   {core.get("size", "N/A")}')
    except Exception:
        pass


# ============================================================================
# 模式 3: --build  从 config.json 回编译 daily.html
# ============================================================================

def cmd_build(config_path, output_path):
    """读取 config.json → 7z AES 加密 → XOR 混淆 → 写出 daily.html"""
    sevenzip = find_7z()
    if sevenzip is None:
        print("错误: 找不到 7z 可执行文件, 请检查 SEVENZIP_PATHS")
        sys.exit(1)

    if not os.path.exists(config_path):
        print(f"错误: 文件不存在: {config_path}")
        sys.exit(1)

    # 读取并验证 config.json
    config_raw = open(config_path, 'rb').read()
    try:
        config = json.loads(config_raw)
    except json.JSONDecodeError as e:
        print(f"错误: {config_path} 不是合法 JSON: {e}")
        sys.exit(1)

    core = config.get('core', {})
    print(f"config.json:")
    print(f'  core.url:    {core.get("url", "N/A")}')
    print(f'  core.sha256: {core.get("sha256", "N/A")}')
    print(f'  core.size:   {core.get("size", "N/A")}')
    print(f"  总大小: {len(config_raw):,} bytes")
    print()

    # 7z 容器内文件名必须是 tmp.dylib (与原始打包工具一致)
    tmpdir = tempfile.mkdtemp()
    try:
        dylib_path = os.path.join(tmpdir, 'tmp.dylib')
        with open(dylib_path, 'wb') as f:
            f.write(config_raw)

        # 7z AES 加密: mx=9, 加密文件头 (-mhe=on)
        new_7z_path = os.path.join(tmpdir, 'new.7z')
        result = subprocess.run(
            [sevenzip, 'a', '-mx=9', '-mhe=on', f'-p{PASSWORD}', new_7z_path, dylib_path],
            capture_output=True, text=True
        )
        if result.returncode != 0:
            print(f"错误: 7z 压缩失败")
            if result.stderr:
                print(f"  {result.stderr.strip()}")
            sys.exit(1)

        new_7z = open(new_7z_path, 'rb').read()
        print(f"7z 压缩: {len(new_7z):,} bytes")

        # XOR 混淆头部
        final = obfuscate_header(new_7z)

        os.makedirs(os.path.dirname(output_path) or '.', exist_ok=True)
        with open(output_path, 'wb') as f:
            f.write(final)

        print(f"输出: {output_path} ({len(final):,} bytes)")

        # 自验证: 重新解包确认内容一致
        print()
        print("自验证: 重新解包...")
        verify_raw = open(output_path, 'rb').read()
        verify_content, _ = extract_7z_payload(verify_raw)
        if verify_content is None:
            print("  失败! 无法解包刚生成的文件")
            sys.exit(1)

        try:
            verify_config = json.loads(verify_content)
            v_core = verify_config.get('core', {})
            if v_core.get('sha256') == core.get('sha256') and v_core.get('size') == core.get('size'):
                print(f"  ✓ 验证通过: sha256={v_core['sha256'][:16]}... size={v_core['size']}")
            else:
                print(f"  警告: 回读数据不一致, 请检查")
        except Exception:
            print(f"  验证通过: 内容 {len(verify_content):,} bytes (非 JSON)")

    finally:
        shutil.rmtree(tmpdir)


# ============================================================================
# 模式 4: --auto  一键自动
# ============================================================================

def cmd_auto(erupt_flee_path, daily_input, daily_output):
    """自动流程: 提取 dylib hash → 更新 daily config → 回编译"""
    print("=" * 60)
    print("自动模式")
    print("=" * 60)

    # Step 1: 计算新 dylib 的 hash
    print(f"\n[1/3] 计算 dylib SHA256...")
    if not os.path.exists(erupt_flee_path):
        print(f"错误: 文件不存在: {erupt_flee_path}")
        sys.exit(1)

    raw = open(erupt_flee_path, 'rb').read()
    content, _ = extract_7z_payload(raw)
    if content is None:
        sys.exit(1)

    new_sha256 = hashlib.sha256(content).hexdigest()
    new_size = len(content)
    print(f"  SHA256: {new_sha256}")
    print(f"  size:   {new_size}")

    # Step 2: 提取 + 更新 config.json
    print(f"\n[2/3] 更新 config...")
    if not os.path.exists(daily_input):
        print(f"错误: 文件不存在: {daily_input}")
        sys.exit(1)

    raw_daily = open(daily_input, 'rb').read()
    config_content, _ = extract_7z_payload(raw_daily)
    if config_content is None:
        sys.exit(1)

    config = json.loads(config_content)
    old_sha256 = config.get('core', {}).get('sha256', 'N/A')
    old_size = config.get('core', {}).get('size', 'N/A')
    print(f"  旧 sha256: {old_sha256}")
    print(f"  旧 size:   {old_size}")

    config.setdefault('core', {})['sha256'] = new_sha256
    config.setdefault('core', {})['size'] = new_size
    updated_json = json.dumps(config, indent=2, ensure_ascii=False).encode('utf-8') + b'\n'

    # 保存更新后的 config.json 到 daily/ 目录
    config_out = os.path.join(DAILY_DIR, "config.json")
    os.makedirs(DAILY_DIR, exist_ok=True)
    with open(config_out, 'wb') as f:
        f.write(updated_json)
    print(f"  已保存: {config_out}")

    # Step 3: 回编译
    print(f"\n[3/3] 回编译 daily.html...")
    cmd_build(config_out, daily_output)

    print(f"\n完成!")
    print(f"  erupt_flee.js: {erupt_flee_path}")
    print(f"  daily.html:    {daily_output}")


# ============================================================================
# main
# ============================================================================

def main():
    parser = argparse.ArgumentParser(
        description="repack_daily.py — 计算 dylib hash / 提取 config / 回编译 daily.html",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  python repack_daily.py --hash result/erupt_flee.js    # 计算 dylib 的 SHA256
  python repack_daily.py --extract                       # 提取 config.json 到当前目录
  python repack_daily.py --build -j config.json          # 用 config.json 回编译 daily.html
  python repack_daily.py --auto                          # 一键自动
        """,
    )

    # 操作模式 (互斥)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--hash", "-c", metavar="PATH", nargs="?", const=None,
                       help="计算 erupt_flee.js 内 dylib 的 SHA256 和大小")
    group.add_argument("--extract", "-x", action="store_true",
                       help="从 daily.html 提取 config.json")
    group.add_argument("--build", "-b", action="store_true",
                       help="从 config.json 回编译 daily.html")
    group.add_argument("--auto", "-a", action="store_true",
                       help="一键自动: 提取 hash → 更新 config → 回编译")

    # 通用参数
    parser.add_argument("--input", "-i", default=None,
                        help="输入 daily.html 路径 (默认 js/daily.html)")
    parser.add_argument("--output", "-o", default=None,
                        help="输出路径")
    parser.add_argument("--config", "-j", default=None,
                        help="config.json 路径 (--build 模式, 默认 daily/config.json)")
    parser.add_argument("--payload", "-p", default=None,
                        help="erupt_flee.js 路径 (--hash / --auto 模式)")

    args = parser.parse_args()

    # 默认模式: --auto
    if not any([args.hash is not None, args.extract, args.build, args.auto]):
        args.auto = True

    # --- --hash ---
    if args.hash is not None:
        path = args.hash if args.hash else (args.payload or os.path.join(RESULT_SYNC_DIR, "erupt_flee.js"))
        cmd_hash(path)

    # --- --extract ---
    elif args.extract:
        input_path = args.input or os.path.join(DAILY_DIR, "daily.html")
        output_path = args.output or os.path.join(DAILY_DIR, "config.json")
        cmd_extract(input_path, output_path)

    # --- --build ---
    elif args.build:
        config_path = args.config or os.path.join(DAILY_DIR, "config.json")
        output_path = args.output or os.path.join(RESULT_SYNC_DIR, "daily.html")
        cmd_build(config_path, output_path)

    # --- --auto ---
    elif args.auto:
        payload_path = args.payload or os.path.join(RESULT_SYNC_DIR, "erupt_flee.js")
        input_path = args.input or os.path.join(DAILY_DIR, "daily.html")
        output_path = args.output or os.path.join(RESULT_SYNC_DIR, "daily.html")
        cmd_auto(payload_path, input_path, output_path)


if __name__ == '__main__':
    main()
