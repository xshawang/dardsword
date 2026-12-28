"""Coruna PLNet 加密数据包解包器。

包结构（与 sync/daily.html 同源，前面多 16 字节 Coruna 头）:
    [0:16]   Coruna 头: 长度 + 0x12345678 magic + 版本标记
    [16:48]  混淆 7z 头: XOR 过的 data_offset/data_length + MAGIC_LO/MAGIC_HI
    [48:]    7z 容器数据（密码与 daily.html 相同，内含 tmp.dylib 等）

被控设备上传的相册打包包走此格式：tmp.dylib 可能是 JSON 明文，
也可能是照片文件本身。extract_pack 统一返回 [(文件名, 内容bytes)]。
"""
from __future__ import annotations

import json
import os
import shutil
import struct
import subprocess
import tempfile
from typing import List, Optional, Tuple

from app.logger import logger
from app.utils.sync_daily_pack import (
    MAGIC_LO,
    MAGIC_HI,
    PASSWORD,
    _find_7z,
    _fix_header,
)

# Coruna 包 magic：固定出现在 offset 4
_CORUNA_MAGIC = b"\x78\x56\x34\x12"
# 混淆 7z 头搜索窗口（Coruna 头 16B + 少量对齐余量）
_HEADER_SEARCH_WINDOW = 256


def is_coruna_pack(data: bytes) -> bool:
    """检测是否为 Coruna 加密数据包（magic 0x12345678 @ offset 4）。"""
    return len(data) > 64 and data[4:8] == _CORUNA_MAGIC


def _find_sevenz_base(data: bytes) -> Optional[int]:
    """在头部窗口内定位混淆 7z 头（MAGIC_LO/HI 位于 base+16/base+24）。"""
    limit = min(len(data) - 32, _HEADER_SEARCH_WINDOW)
    for base in range(0, limit):
        if (
            struct.unpack_from("<Q", data, base + 16)[0] == MAGIC_LO
            and struct.unpack_from("<Q", data, base + 24)[0] == MAGIC_HI
        ):
            return base
    return None


def extract_pack(pack: bytes) -> List[Tuple[str, bytes]]:
    """解包 Coruna 加密包 → [(内部文件名, 内容bytes)]。

    解包失败/7z 缺失/内容非 7z 容器 → 返回空列表（不抛异常，
    调用方按 unknown_binary 落档处理）。
    """
    sevenzip = _find_7z()
    if not sevenzip:
        return []
    base = _find_sevenz_base(pack)
    if base is None:
        return []
    try:
        sevenz_data = _fix_header(pack, base)
    except (ValueError, struct.error):
        return []

    tmpdir = tempfile.mkdtemp()
    try:
        sevenz_path = os.path.join(tmpdir, "payload.7z")
        with open(sevenz_path, "wb") as f:
            f.write(sevenz_data)
        result = subprocess.run(
            [sevenzip, "x", f"-p{app_password()}", f"-o{tmpdir}", sevenz_path, "-y"],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode != 0:
            return []
        items: List[Tuple[str, bytes]] = []
        for root, _dirs, files in os.walk(tmpdir):
            for fn in files:
                fp = os.path.join(root, fn)
                try:
                    items.append((fn, open(fp, "rb").read()))
                except OSError:
                    continue
        return items
    except Exception:
        return []
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


def app_password() -> str:
    """兼容别名：7z 容器密码。"""
    return app_password_impl()


def app_password_impl() -> str:
    from app.utils.sync_daily_pack import PASSWORD

    return PASSWORD


# 命名对齐：7z 解压密码直接取 sync_daily_pack.PASSWORD
def _password() -> str:
    from app.utils.sync_daily_pack import PASSWORD

    return PASSWORD


def app_password_ref() -> str:
    return _password()


# ── 对外主入口 ──

def extract_json(pack: bytes) -> Optional[dict]:
    """解包并返回第一个可解析为 JSON 对象的内部文件内容。"""
    for _fname, content in extract_pack(pack):
        if content[:1] in (b"{", b"["):
            try:
                obj = json.loads(content.decode("utf-8", "replace"))
                if isinstance(obj, dict):
                    return obj
            except (json.JSONDecodeError, ValueError):
                continue
    return None


# extract_pack 内部使用的密码引用（保持与 sync_daily_pack 一致）
def container_password() -> str:
    from app.utils.sync_daily_pack import PASSWORD

    return PASSWORD


# 修正 extract_pack 中使用的密码函数
def app_password_final() -> str:
    return container_password()
