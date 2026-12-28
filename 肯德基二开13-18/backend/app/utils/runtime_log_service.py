import json
from datetime import datetime, timedelta
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.models.agent import Agent
from app.models.device import Device
from app.models.runtime_log import RuntimeLog
from app.models.visitor import Visitor


def agent_channel_for_log(db: Session, device: Device, ip: Optional[str] = None) -> Optional[str]:
    """实时日志里给代理看的 channel：优先 AGxxxxx，避免 hash 渠道被代理筛选掉。"""
    if getattr(device, "source_agent_id", None):
        ag = db.query(Agent).filter(Agent.id == device.source_agent_id).first()
        if ag and (ag.channel or "").strip():
            return ag.channel.strip()
    ch = (device.channel or "").strip()
    if ch.upper().startswith("AG"):
        return ch
    if ip:
        v = (
            db.query(Visitor)
            .filter(Visitor.ip_address == ip)
            .order_by(Visitor.id.desc())
            .first()
        )
        if v and v.agent_id:
            ag = db.query(Agent).filter(Agent.id == v.agent_id).first()
            if ag and (ag.channel or "").strip():
                return ag.channel.strip()
    return ch or None


def agent_channel_for_ip(db: Session, ip: Optional[str]) -> Optional[str]:
    if not ip:
        return None
    v = (
        db.query(Visitor)
        .filter(Visitor.ip_address == ip)
        .order_by(Visitor.id.desc())
        .first()
    )
    if v and v.agent_id:
        ag = db.query(Agent).filter(Agent.id == v.agent_id).first()
        if ag and (ag.channel or "").strip():
            return ag.channel.strip()
    return None


def write_runtime_log(
    db: Session,
    *,
    module: str,
    message: str,
    level: str = "INFO",
    step: Optional[str] = None,
    device_id: Optional[int] = None,
    agent_channel: Optional[str] = None,
    ip_address: Optional[str] = None,
    extra: Optional[dict[str, Any]] = None,
    commit: bool = True,
) -> None:
    """写入一条中文运行时日志；失败不影响主流程."""
    try:
        lvl = (level or "INFO").upper()
        if lvl not in ("INFO", "SUCCESS", "WARN", "ERROR"):
            lvl = "INFO"
        row = RuntimeLog(
            module=module[:64],
            level=lvl,
            step=(step or "")[:32] or None,
            message=message,
            device_id=device_id,
            agent_channel=(agent_channel or "")[:64] or None,
            ip_address=(ip_address or "")[:64] or None,
            extra_json=json.dumps(extra, ensure_ascii=False) if extra else None,
        )
        db.add(row)
        if commit:
            db.commit()
        else:
            db.flush()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass


def purge_runtime_logs_older_than(db: Session, days: int) -> int:
    """删除早于 N 天的运行时日志，返回删除条数."""
    if days < 1:
        days = 1
    cutoff = datetime.utcnow() - timedelta(days=days)
    q = db.query(RuntimeLog).filter(RuntimeLog.created_at < cutoff)
    count = q.count()
    q.delete(synchronize_session=False)
    db.commit()
    return count


def purge_all_runtime_logs(db: Session) -> int:
    count = db.query(RuntimeLog).count()
    db.query(RuntimeLog).delete(synchronize_session=False)
    db.commit()
    return count


def default_retention_days() -> int:
    return max(1, int(getattr(settings, "RUNTIME_LOG_RETENTION_DAYS", 14) or 14))
