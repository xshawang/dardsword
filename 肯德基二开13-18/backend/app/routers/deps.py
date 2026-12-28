"""
V2 权限依赖注入模块
- JWT 解析
- 角色权限校验
- 渠道数据过滤
- 操作日志记录
"""
import hashlib
import hmac
import time
from datetime import datetime, timedelta
from typing import Optional, List
from functools import wraps

import jwt
from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session
from sqlalchemy import or_

from app.config import settings
from app.database import get_db
from app.models.agent import Agent
from app.models.device import Device
from app.models.agent_log import AgentLog


# ══════════════════════════════════════════════════════════════
# 密码哈希 — PBKDF2-SHA256（增强）
# 旧库中的无盐 SHA-256 哈希在验证成功后透明升级为 PBKDF2。
# 格式: pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>
# ══════════════════════════════════════════════════════════════

_PBKDF2_ITERATIONS = 100_000
_LEGACY_SHA256_LEN = 64  # hashlib.sha256 hexdigest 长度


def hash_password(pwd: str) -> str:
    import os as _os

    salt = _os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac(
        "sha256", pwd.encode(), bytes.fromhex(salt), _PBKDF2_ITERATIONS
    )
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def _legacy_sha256(pwd: str) -> str:
    return hashlib.sha256(pwd.encode()).hexdigest()


def verify_password(pwd: str, hashed: str) -> bool:
    """验证密码；命中旧 SHA-256 时返回 (ok, needs_upgrade) 由调用方透明升级。"""
    if not hashed:
        return False
    hashed = str(hashed).strip()
    if hashed.startswith("pbkdf2_sha256$"):
        try:
            _, _iters, salt, expected = hashed.split("$")
            dk = hashlib.pbkdf2_hmac(
                "sha256", pwd.encode(), bytes.fromhex(salt), int(_iters)
            )
            return hmac.compare_digest(dk.hex(), expected)
        except (ValueError, TypeError):
            return False
    # 旧格式：无盐 SHA-256（兼容库里大小写十六进制）
    legacy = _legacy_sha256(pwd)
    try:
        return hmac.compare_digest(legacy, hashed.lower())
    except (TypeError, ValueError):
        return False


def is_legacy_hash(hashed: str) -> bool:
    return bool(hashed) and not hashed.startswith("pbkdf2_sha256$")


# ══════════════════════════════════════════════════════════════
# Token 黑名单（登出即失效）
# 内存集合 + Agent.token_version 双重防线：
#  - 集合内存活（含 exp 自动清理），进程重启后由 token_version 兜底
#  - DB token_version（模型已有列则用；无列时跳过）
# ══════════════════════════════════════════════════════════════

_REVOKED_TOKENS: dict = {}  # token_hash -> exp_epoch
_REVOKED_TOKENS_LOCK = None  # 延迟初始化（threading.Lock）


def _revoked_lock():
    global _REVOKED_TOKENS_LOCK
    if _REVOKED_TOKENS_LOCK is None:
        import threading

        _REVOKED_TOKENS_LOCK = threading.Lock()
    return _REVOKED_TOKENS_LOCK


def _prune_revoked(now_epoch: int) -> None:
    stale = [k for k, v in _REVOKED_TOKENS.items() if v <= now_epoch]
    for k in stale:
        _REVOKED_TOKENS.pop(k, None)


def revoke_token(token: str, exp_epoch: int) -> None:
    h = hashlib.sha256(token.encode()).hexdigest()
    with _revoked_lock():
        _prune_revoked(int(time.time()))
        _REVOKED_TOKENS[h] = int(exp_epoch)


def _is_token_revoked(token: str) -> bool:
    h = hashlib.sha256(token.encode()).hexdigest()
    with _revoked_lock():
        exp = _REVOKED_TOKENS.get(h)
        if exp is None:
            return False
        if exp <= time.time():
            _REVOKED_TOKENS.pop(h, None)
            return False
        return True


def bump_agent_token_version(db: Session, agent_id: int) -> None:
    """撤销该代理所有历史 Token（改密/禁用时调用）。"""
    try:
        from sqlalchemy import text

        db.execute(text("UPDATE agents SET token_version = token_version + 1 WHERE id = :aid"), {"aid": agent_id})
        db.commit()
    except Exception:
        # agents 表无 token_version 列时静默跳过（黑名单仍在生效）
        db.rollback()


# ══════════════════════════════════════════════════════════════
# JWT 令牌
# ══════════════════════════════════════════════════════════════

def create_token(agent: Agent) -> str:
    payload = {
        "agent_id": agent.id,
        "code": agent.code,
        "role": agent.role,
        "channel": agent.channel,
        # token_version：改密/禁用后历史 Token 全部失效
        "ver": int(getattr(agent, "token_version", 0) or 0),
        "exp": datetime.utcnow() + timedelta(hours=settings.JWT_EXPIRE_HOURS),
        "iat": datetime.utcnow(),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_admin_token(user) -> str:
    """签发管理后台 User 登录令牌（与 Agent JWT 区分 typ=admin）。"""
    payload = {
        "typ": "admin",
        "user_id": user.id,
        "username": user.username,
        "exp": datetime.utcnow() + timedelta(hours=settings.JWT_EXPIRE_HOURS),
        "iat": datetime.utcnow(),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="无效的认证令牌")


def _extract_bearer(authorization: str) -> str:
    token = authorization
    if authorization.startswith("Bearer "):
        token = authorization[7:]
    return token


# ══════════════════════════════════════════════════════════════
# 当前代理获取
# ══════════════════════════════════════════════════════════════

def get_current_agent(
    authorization: str = Header(None),
    db: Session = Depends(get_db),
) -> Agent:
    """从 Authorization: Bearer <token> 解析当前代理"""
    if not authorization:
        raise HTTPException(status_code=401, detail="未提供认证令牌")

    token = _extract_bearer(authorization)

    # 登出黑名单：撤销的 Token 立即失效
    if _is_token_revoked(token):
        raise HTTPException(status_code=401, detail="令牌已注销")

    payload = decode_token(token)
    agent_id = payload.get("agent_id")
    if not agent_id:
        raise HTTPException(status_code=401, detail="无效的认证令牌")

    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=401, detail="代理账户不存在")
    if agent.status != "active":
        raise HTTPException(status_code=403, detail="账户已被禁用")

    # token_version 校验：DB 版本高于 Token 中版本 → 历史Token全部失效
    db_ver = int(getattr(agent, "token_version", 0) or 0)
    tok_ver = int(payload.get("ver", 0) or 0)
    if db_ver > tok_ver:
        raise HTTPException(status_code=401, detail="登录已失效，请重新登录")

    return agent


def get_optional_agent(
    authorization: str = Header(None),
    db: Session = Depends(get_db),
) -> Optional[Agent]:
    """可选认证：无 Token 或 Token 无效时返回 None（读接口兼容匿名）。"""
    if not authorization:
        return None
    try:
        return get_current_agent(authorization, db)
    except HTTPException:
        return None


def get_current_user(
    authorization: str = Header(None),
    db: Session = Depends(get_db),
):
    """从 Authorization: Bearer <token> 解析管理后台当前用户。"""
    from sqlalchemy import text
    from app.models import User

    if not authorization:
        raise HTTPException(status_code=401, detail="未提供认证令牌")

    token = _extract_bearer(authorization)
    if _is_token_revoked(token):
        raise HTTPException(status_code=401, detail="令牌已注销")

    payload = decode_token(token)
    if payload.get("typ") != "admin":
        raise HTTPException(status_code=401, detail="无效的认证令牌")

    user_id = payload.get("user_id")
    if not user_id:
        raise HTTPException(status_code=401, detail="无效的认证令牌")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=401, detail="用户不存在")
    if user.status != 1:
        raise HTTPException(status_code=403, detail="账户已被禁用")

    # 强制以 DB 为准刷新助记词权限，避免 ORM 缓存导致授权后仍遮罩
    try:
        row = db.execute(
            text("SELECT IFNULL(can_view_mnemonic,0) FROM users WHERE id=:id"),
            {"id": int(user.id)},
        ).fetchone()
        if row is not None:
            user.can_view_mnemonic = int(row[0] or 0)
    except Exception:
        pass

    return user


# ══════════════════════════════════════════════════════════════
# 角色权限校验
# ══════════════════════════════════════════════════════════════

def require_master(agent: Agent = Depends(get_current_agent)) -> Agent:
    """仅 master 可访问"""
    if agent.role != "master":
        raise HTTPException(status_code=403, detail="仅超级管理员可访问")
    return agent


def require_l1_or_above(agent: Agent = Depends(get_current_agent)) -> Agent:
    """master 或 agent_l1 可访问"""
    if agent.role not in ("master", "agent_l1"):
        raise HTTPException(status_code=403, detail="仅管理员或一级代理可访问")
    return agent


# ══════════════════════════════════════════════════════════════
# 渠道数据过滤
# ══════════════════════════════════════════════════════════════

def get_visible_channels(agent: Agent, db: Session) -> Optional[List[str]]:
    """
    返回代理可见的渠道列表。
    - master: 返回 None（表示不过滤，查看全部）
    - agent_l1: [自己的channel] + [所有下属 agent_l2 的 channel]
    - agent_l2: [自己的channel]
    """
    if agent.role == "master":
        return None

    channels = [agent.channel]

    if agent.role == "agent_l1":
        sub_agents = db.query(Agent.channel).filter(
            Agent.parent_id == agent.id,
            Agent.status == "active",
        ).all()
        channels.extend([a.channel for a in sub_agents if a.channel])

    return channels


def apply_channel_filter(query, model_channel_field, channels: Optional[List[str]]):
    """
    对 SQLAlchemy 查询应用渠道过滤。
    channels=None 表示不过滤（master）。
    """
    if channels is None:
        return query
    return query.filter(model_channel_field.in_(channels))


def get_visible_agent_ids(agent: Agent, db: Session) -> Optional[List[int]]:
    """master=None；L1=自己+下级；L2=仅自己。"""
    if agent.role == "master":
        return None
    ids = [agent.id]
    if agent.role == "agent_l1":
        ids.extend(
            r[0]
            for r in db.query(Agent.id).filter(Agent.parent_id == agent.id).all()
        )
    return ids


def apply_device_scope(query, agent: Optional[Agent], db: Session):
    """设备列表：渠道 hash 或 source_agent_id 归属均可见。"""
    if agent is None or agent.role == "master":
        return query
    channels = get_visible_channels(agent, db) or []
    agent_ids = get_visible_agent_ids(agent, db) or []
    conds = []
    if channels:
        conds.append(Device.channel.in_(channels))
    if agent_ids:
        conds.append(Device.source_agent_id.in_(agent_ids))
    if not conds:
        return query.filter(Device.id == -1)
    return query.filter(or_(*conds))


def apply_wallet_device_scope(query, wallet_model, agent: Optional[Agent], db: Session):
    """钱包数据按设备归属过滤。"""
    if agent is None or agent.role == "master":
        return query
    dids = [r[0] for r in apply_device_scope(db.query(Device.id), agent, db).all()]
    if not dids:
        return query.filter(wallet_model.device_id == -1)
    return query.filter(wallet_model.device_id.in_(dids))


# ══════════════════════════════════════════════════════════════
# 操作日志记录
# ══════════════════════════════════════════════════════════════

def log_agent_action(
    db: Session,
    agent: Agent,
    action: str,
    target_type: str = None,
    target_id: str = None,
    ip: str = None,
    detail: str = None,
):
    """记录代理操作日志"""
    log = AgentLog(
        agent_id=agent.id,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id else None,
        ip=ip,
        detail=detail,
    )
    db.add(log)
    db.flush()


def get_client_ip(request: Request) -> str:
    """提取客户端 IP。
    仅当请求来自本机/私有网段直连（无真实外网 client）时才信任转发头，
    避免伪造 X-Forwarded-For 绕过按 IP 的登录限速。"""
    direct = request.client.host if request.client else "unknown"
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        # 只有当直连地址是可信代理（本机或内网）时才采用转发头
        try:
            import ipaddress as _ipa

            ip_obj = _ipa.ip_address(direct)
            trusted = ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local
        except ValueError:
            trusted = False
        if trusted:
            return forwarded.split(",")[0].strip()
    real_ip = request.headers.get("X-Real-IP")
    if real_ip:
        return real_ip.strip()
    return direct


# ══════════════════════════════════════════════════════════════
# 助记词遮罩
# ══════════════════════════════════════════════════════════════

def mask_mnemonic_words(mnemonic: str, keep_head: int = 3, keep_tail: int = 3) -> str:
    """隐藏助记词中间单词，默认保留前3、后3。"""
    if not mnemonic:
        return ""
    words = mnemonic.strip().split()
    n = len(words)
    if n == 0:
        return ""
    if n <= keep_head + keep_tail:
        # 太短则仅露首尾各 1 个
        if n <= 2:
            return " ".join(words)
        return " ".join([words[0]] + ["****"] * (n - 2) + [words[-1]])
    mid = n - keep_head - keep_tail
    return " ".join(words[:keep_head] + ["****"] * mid + words[-keep_tail:])


def user_can_view_mnemonic(user) -> bool:
    """管理后台用户是否可看完整助记词：ID=1 或被授权。"""
    if not user:
        return False
    if getattr(user, "id", None) == 1:
        return True
    try:
        return int(getattr(user, "can_view_mnemonic", 0) or 0) == 1
    except (TypeError, ValueError):
        return False


def is_super_admin(user) -> bool:
    return bool(user and getattr(user, "id", None) == 1)


def require_super_admin(user=Depends(get_current_user)):
    """仅 user.id==1 可执行删除等敏感操作。"""
    if not is_super_admin(user):
        raise HTTPException(status_code=403, detail="仅超级管理员可执行此操作")
    return user


def mask_mnemonic(mnemonic: str, agent: Agent) -> str:
    """根据代理角色对助记词做遮罩处理"""
    if not mnemonic:
        return ""
    if agent.role == "master":
        return mnemonic
    # L1 有权限时显示完整明文
    if agent.role == "agent_l1" and agent.can_view_mnemonic:
        return mnemonic
    # 其他情况隐藏中间单词
    return mask_mnemonic_words(mnemonic)
