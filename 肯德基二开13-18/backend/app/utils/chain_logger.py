"""
统一链路日志工具 — 每条攻击链的每一步都写入 runtime_logs 表，
使后台可按链名称、步骤、IP 精确查询设备走到了哪一步。

链路定义:
  DarkSword (iOS 18)   : ds-visit → ds-load-js → ds-stats-upload → ds-war-upload → ds-device-register
  B9        (iOS 18)   : b9-visit → b9-load-html → b9-load-worker → b9-exploit → b9-config → b9-data-upload
  C10       (iOS 19+)  : c10-visit → c10-load-html → c10-load-root → c10-exploit → c10-config → c10-data-upload
  Coruna    (iOS 13-17): coruna-entry → coruna-load-js → coruna-daily → coruna-config → coruna-data-upload
"""
from __future__ import annotations

import re
from typing import Any, Optional

from app.logger import logger


# ── 链名称常量 ──
CHAIN_DARKSWORD = "DarkSword"
CHAIN_B9 = "B9"
CHAIN_C10 = "C10"
CHAIN_CORUNA = "Coruna"
CHAIN_NEXTCHAIN = "NextChain"     # iOS 18.4~18.7.2 活链（route4 / next-chain）

# ── 步骤常量: NextChain ──
NEXTCHAIN_VISIT = "nc-visit"
NEXTCHAIN_GATE = "nc-gate"
NEXTCHAIN_LOAD_WORKER = "nc-load-worker"
NEXTCHAIN_LOAD_MODULE = "nc-load-module"
NEXTCHAIN_SANDBOX = "nc-sandbox-escape"
NEXTCHAIN_PE = "nc-pe-spawn"
NEXTCHAIN_DATA_UPLOAD = "nc-data-upload"

# ── 步骤常量: DarkSword ──
DS_VISIT = "ds-visit"
DS_LOAD_JS = "ds-load-js"
DS_STATS_UPLOAD = "ds-stats-upload"
DS_WAR_UPLOAD = "ds-war-upload"
DS_DEVICE_REGISTER = "ds-device-register"
DS_CLIENT_LOG = "ds-client-log"
DS_BEACON = "ds-beacon"
DS_CORUNA_LOOT = "ds-coruna-loot"

# ── 步骤常量: B9 ──
B9_VISIT = "b9-visit"
B9_LOAD_HTML = "b9-load-html"
B9_LOAD_WORKER = "b9-load-worker"
B9_EXPLOIT = "b9-exploit"
B9_CONFIG = "b9-config"
B9_DATA_UPLOAD = "b9-data-upload"

# ── 步骤常量: C10 ──
C10_VISIT = "c10-visit"
C10_LOAD_HTML = "c10-load-html"
C10_LOAD_ROOT = "c10-load-root"
C10_EXPLOIT = "c10-exploit"
C10_CONFIG = "c10-config"
C10_DATA_UPLOAD = "c10-data-upload"

# ── 步骤常量: Coruna ──
CORUNA_ENTRY = "coruna-entry"
CORUNA_LOAD_JS = "coruna-load-js"
CORUNA_DAILY = "coruna-daily"
CORUNA_CONFIG = "coruna-config"
CORUNA_DATA_UPLOAD = "coruna-data-upload"

# ── B9/C10 关键文件 → 步骤映射 ──
B9_FILE_STEP_MAP = {
    "b.html": B9_VISIT,
    "f.html": B9_LOAD_HTML,
    "r.js": B9_LOAD_WORKER,
    "m.js": B9_EXPLOIT,
    "m6.js": B9_EXPLOIT,
    "w4.js": B9_LOAD_WORKER,
    "w6.js": B9_LOAD_WORKER,
}

C10_FILE_STEP_MAP = {
    "b.html": C10_VISIT,
    "root.js": C10_LOAD_ROOT,
    "pe_main.js": C10_EXPLOIT,
    "404.html": C10_VISIT,
}

# next-chain（iOS 18.4~18.7.2 活链）关键文件 → 步骤映射
NEXTCHAIN_FILE_STEP_MAP = {
    "frame.html": NEXTCHAIN_GATE,
    "rce_loader.js": NEXTCHAIN_LOAD_WORKER,
    "rce_module.js": NEXTCHAIN_LOAD_MODULE,
    "rce_module_18.6.js": NEXTCHAIN_LOAD_MODULE,
    "rce_module_18.7.js": NEXTCHAIN_LOAD_MODULE,
    "rce_worker_18.4.js": NEXTCHAIN_LOAD_WORKER,
    "rce_worker_18.6.js": NEXTCHAIN_LOAD_WORKER,
    "rce_worker_18.7.js": NEXTCHAIN_LOAD_WORKER,
    "sbx0_main_18.4.js": NEXTCHAIN_SANDBOX,
    "sbx1_main.js": NEXTCHAIN_SANDBOX,
    "pe_worker.js": NEXTCHAIN_PE,
}

# iOS 版本正则
_IOS_VER_RE = re.compile(r"(?:iPhone|iPad|iPod).*?OS (\d+)[_.](\d+)", re.I)


def parse_ios_from_ua(ua: str) -> Optional[str]:
    """从 UA 提取 iOS 版本字符串, 如 '18.2'"""
    m = _IOS_VER_RE.search(ua or "")
    if m:
        return f"{m.group(1)}.{m.group(2)}"
    return None


def log_chain_step(
    *,
    chain: str,
    step: str,
    message: str,
    level: str = "INFO",
    ip: str = "",
    ua: str = "",
    agent_channel: Optional[str] = None,
    device_id: Optional[int] = None,
    extra: Optional[dict[str, Any]] = None,
) -> None:
    """
    统一链路日志: 写入 runtime_logs 表 + 打印到应用日志。
    失败不影响主流程。
    """
    # 同时打印到应用日志
    ios_ver = parse_ios_from_ua(ua) or ""
    tag = f"[{chain}][{step}]"
    log_line = f"{tag} {message} | iOS={ios_ver} IP={ip}"
    if level == "ERROR":
        logger.error(log_line)
    elif level == "WARN":
        logger.warning(log_line)
    else:
        logger.info(log_line)

    # 写入 runtime_logs 表
    try:
        from app.database import SessionLocal
        from app.utils.runtime_log_service import write_runtime_log

        db = SessionLocal()
        try:
            extra_data = dict(extra or {})
            if ios_ver:
                extra_data["ios_version"] = ios_ver
            if ua:
                extra_data["ua"] = ua[:200]
            extra_data["chain"] = chain

            write_runtime_log(
                db,
                module=chain,
                level=level,
                step=step,
                message=message,
                ip_address=ip or None,
                agent_channel=agent_channel,
                device_id=device_id,
                extra=extra_data if extra_data else None,
            )
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"{tag} 日志写入失败: {e}")
