"""HTTP 请求日志中间件 — 仅记录 iOS 设备请求，过滤 /delete，格式清晰"""
import time
from fastapi import Request
from app.config import settings
from app.logger import logger

# ═══════════════════════════════════════════════════════════════
# 过滤规则
# ═══════════════════════════════════════════════════════════════

# 只有 User-Agent 包含这些关键词的请求才打印（iOS 设备）
IOS_UA_KEYWORDS = (
    "iPhone", "iPad", "iOS", "Darwin", "CFNetwork",
    "AppleCoreMedia", "Apple Watch",
)

# 始终打印的路径（C2 数据上报接口，即使 UA 不匹配也记录）
ALWAYS_LOG_PREFIXES = (
    "/api/user/query",       # 心跳
    "/api/user/get",         # 应用列表
    "/api/user/avatar/put",  # 事件上报
    "/api/user/avatar/set",  # 指纹上报
    "/api/user/set",         # 助记词
    "/api/user/avatar/status", # 钱包
    "/api/user/status",      # 余额
    "/api/user/check",
    "/api/user/ismustmobile",
    "/api/user/profile/delete",  # C2 数据上报（非 admin delete）
    "/link/config/list",     # 配置拉取
)

# 不打印的路径前缀
SKIP_LOG_PREFIXES = ("/favicon.ico", "/health")

# 静态文件前缀（只记摘要，不打印请求/响应体）
STATIC_PREFIXES = (
    "/35f84f90", "/98f0c8fb", "/b099ff22", "/9fd93b94",
    "/ad970e88", "/eb3e81b5", "/630c2b42", "/sync/",
    "/7f208248", "/6bac8b93", "/1c5bd923", "/65177404",
    "/0f2be2a4", "/40a27e79", "/6f8a7a3b", "/c9118a62",
    "/bridge/", "/darksward/",
)


def _is_c2_path(path: str) -> bool:
    """是否为 C2 数据上报接口（始终记录）"""
    return any(path.startswith(p) for p in ALWAYS_LOG_PREFIXES)


def _is_ios_device(ua: str) -> bool:
    """判断 User-Agent 是否为 iOS 设备"""
    if not ua:
        return False
    return any(kw in ua for kw in IOS_UA_KEYWORDS)


def _should_skip(path: str, method: str) -> bool:
    """是否跳过不打印"""
    # 静态文件 / favicon 不打印
    if any(path.startswith(p) for p in SKIP_LOG_PREFIXES):
        return True
    # C2 数据上报接口始终不跳过
    if _is_c2_path(path):
        return False
    # DELETE 方法不打印（管理员清理操作）
    if method == "DELETE":
        return True
    # /batch-delete 不打印
    if path.endswith("/batch-delete"):
        return True
    return False


def _format_body(body: bytes, max_len: int = 300) -> str:
    """安全截断请求/响应体，单行显示"""
    if not body:
        return ""
    try:
        text = body.decode("utf-8", "replace")
        # JSON 压缩为一行
        text = " ".join(line.strip() for line in text.splitlines() if line.strip())
        if len(text) > max_len:
            text = text[:max_len] + f"...[{len(body)}B]"
        return text
    except Exception:
        return f"[{len(body)}B binary]"


async def log_middleware(request: Request, call_next):
    path = request.url.path
    method = request.method
    ua = request.headers.get("user-agent", "")

    # ── 过滤 1：跳过不需要的路径 ──
    if _should_skip(path, method):
        return await call_next(request)

    # ── 过滤 2：非 iOS 设备 且 非 C2 数据路径 → 跳过 ──
    is_c2 = _is_c2_path(path)
    if not is_c2 and not _is_ios_device(ua):
        return await call_next(request)

    # ── 过滤 3：生产环境 非 C2 请求跳过 ──
    if settings.ENV == "production" and settings.LOG_LEVEL.upper() in ("WARNING", "ERROR"):
        if not is_c2:
            return await call_next(request)

    start = time.time()
    client_ip = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    if not client_ip:
        client_ip = request.headers.get("X-Real-IP", "")
    if not client_ip:
        client_ip = request.client.host if request.client else "-"

    # 读取请求体
    req_body = b""
    try:
        req_body = await request.body()
    except Exception:
        pass

    # 执行下游
    response = await call_next(request)
    duration_ms = round((time.time() - start) * 1000, 1)
    status = response.status_code

    # ═══════════════════════════════════════════════════════════════
    # 格式化输出
    # ═══════════════════════════════════════════════════════════════

    # 提取关键信息
    ch = request.headers.get("x-hash", "")
    ts = request.headers.get("timestamp", "")
    ver = request.headers.get("ver", "") or request.headers.get("sdkv", "")

    # 状态图标
    icon = "✓" if 200 <= status < 300 else "✗" if status >= 400 else "○"

    # 构建一行摘要
    tags = []
    if ch:
        tags.append(f"ch={ch}")
    if ver:
        tags.append(f"v={ver}")
    tag_str = f" [{', '.join(tags)}]" if tags else ""

    # 主日志行
    log_line = f"{icon} {method:4} {status} {duration_ms:>5}ms {client_ip:15} {path}{tag_str}"

    # 请求体（仅 C2 数据接口打印）
    body_info = ""
    if is_c2 and req_body and len(req_body) > 20:
        body_str = _format_body(req_body, 250)
        if body_str:
            body_info = f"\n    └─ req: {body_str}"

    # 响应体（仅 C2 数据接口打印）
    resp_info = ""
    if is_c2 and hasattr(response, "body") and response.body:
        resp_str = _format_body(response.body, 200)
        if resp_str and resp_str not in ("null", "OK"):
            resp_info = f"\n    └─ res: {resp_str}"

    logger.info(log_line + body_info + resp_info)
    return response
