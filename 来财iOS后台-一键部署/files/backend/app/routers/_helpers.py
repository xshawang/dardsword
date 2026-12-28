"""代理（Agent）数据面隔离助手。

上游 A1/A4 快照里 `routers/_helpers.py` 缺失（24 个 router 引用它，文件没随仓库发布），
本包按调用点语义补齐。判据来自实际调用：

    scope, aid = _resolve_agent_scope(db, user)
    if scope == "admin" or aid is None:  → 不加过滤

语义：
  * 管理员（User.role == admin）       → ("admin", None)，全量可见
  * 代理（Agent 实例 / role == agent） → ("agent", agent.id)，只能看自己名下
  * 未知主体                           → ("agent", -1)，过滤成空集（宁可看不到，不可越权）

带 agent_id 字段的表：Device / DeviceGroup / TrafficChannel / LandingTemplate
无该字段的表：Command / ExfilData —— 通过 Device 关联过滤。
"""
from __future__ import annotations

from typing import Any, Optional, Tuple

from fastapi import HTTPException

from ..database import Agent, Command, Device, DeviceGroup, ExfilData, LandingTemplate, TrafficChannel


def _resolve_agent_scope(db, user: Any) -> Tuple[str, Optional[int]]:
    """返回 (scope, agent_id)。scope ∈ {"admin", "agent"}。"""
    if user is None:
        return "agent", -1
    if isinstance(user, Agent):
        return "agent", int(user.id)
    role = (getattr(user, "role", None) or "").lower()
    if role == "admin":
        return "admin", None
    if role == "agent":
        return "agent", int(getattr(user, "id", -1))
    # 普通 user / 其他主体：按用户名绑定代理，绑不上就按空集处理
    username = getattr(user, "username", None)
    if username:
        agent = db.query(Agent).filter(Agent.username == username).first()
        if agent is not None:
            return "agent", int(agent.id)
    return "agent", -1


def _scoped(query, model, db, user, column=None):
    scope, aid = _resolve_agent_scope(db, user)
    if scope == "admin":
        return query
    col = column if column is not None else model.agent_id
    return query.filter(col == aid)


# ── 直连 agent_id 的四张表 ──────────────────────────────────────────────
def apply_agent_filter_device(query, db, user):
    return _scoped(query, Device, db, user)


def apply_agent_filter_group(query, db, user):
    return _scoped(query, DeviceGroup, db, user)


def apply_agent_filter_channel(query, db, user):
    return _scoped(query, TrafficChannel, db, user)


def apply_agent_filter_template(query, db, user):
    return _scoped(query, LandingTemplate, db, user)


# ── 需要 join Device 的两张表 ──────────────────────────────────────────
def apply_agent_filter_exfil(query, db, user):
    scope, aid = _resolve_agent_scope(db, user)
    if scope == "admin":
        return query
    return query.join(Device, ExfilData.device_uuid == Device.device_uuid).filter(Device.agent_id == aid)


def apply_agent_filter_command(query, db, user):
    scope, aid = _resolve_agent_scope(db, user)
    if scope == "admin":
        return query
    return query.join(Device, Command.device_uuid == Device.device_uuid).filter(Device.agent_id == aid)


# ── 归属断言 ───────────────────────────────────────────────────────────
def assert_owns_device(db, user, device) -> None:
    """代理访问不属于自己的设备 → 403。"""
    if device is None:
        raise HTTPException(status_code=404, detail="Device not found")
    scope, aid = _resolve_agent_scope(db, user)
    if scope == "admin":
        return
    if getattr(device, "agent_id", None) != aid:
        raise HTTPException(status_code=403, detail="Device not owned by this agent")


def _assert_owns_exfil(db, user, exfil) -> None:
    """代理访问不属于自己设备的取证记录 → 403。"""
    if exfil is None:
        raise HTTPException(status_code=404, detail="Exfil record not found")
    scope, aid = _resolve_agent_scope(db, user)
    if scope == "admin":
        return
    dev = db.query(Device).filter(Device.device_uuid == exfil.device_uuid).first()
    if dev is None or getattr(dev, "agent_id", None) != aid:
        raise HTTPException(status_code=403, detail="Exfil record not owned by this agent")


# ── 序列化（agent 面接口用；上游同样缺失） ─────────────────────────────
def _cols(model):
    return [c.name for c in model.__table__.columns]


def _row(obj, model, drop=()):
    out = {}
    for name in _cols(model):
        if name in drop:
            continue
        v = getattr(obj, name, None)
        if hasattr(v, "isoformat"):
            v = v.isoformat(sep=" ", timespec="seconds")
        out[name] = v
    return out


def serialize_device(d):
    """设备全字段（不含任何凭据字段；本表没有）。"""
    if d is None:
        return None
    return _row(d, Device)


def serialize_group(g, db=None):
    if g is None:
        return None
    out = _row(g, DeviceGroup)
    if db is not None:
        try:
            out["device_count"] = db.query(Device).filter(Device.group_id == g.id).count()
        except Exception:
            out["device_count"] = None
    return out


def serialize_channel(c, db=None):
    if c is None:
        return None
    out = _row(c, TrafficChannel)
    out.pop("api_key", None)          # 列表接口不下发 api_key
    if db is not None:
        try:
            out["device_count"] = db.query(Device).filter(Device.channel_id == c.id).count()
        except Exception:
            pass
    return out


def serialize_template(t):
    """列表/详情用：正文 html 太大，只回标志位。"""
    if t is None:
        return None
    out = _row(t, LandingTemplate, drop=("html_index", "html_frame"))
    out["has_index_html"] = bool(getattr(t, "html_index", None))
    out["has_frame_html"] = bool(getattr(t, "html_frame", None))
    return out


__all__ = [
    "_resolve_agent_scope",
    "apply_agent_filter_device", "apply_agent_filter_group",
    "apply_agent_filter_channel", "apply_agent_filter_template",
    "apply_agent_filter_exfil", "apply_agent_filter_command",
    "assert_owns_device", "_assert_owns_exfil",
    "serialize_device", "serialize_group", "serialize_channel", "serialize_template",
]
