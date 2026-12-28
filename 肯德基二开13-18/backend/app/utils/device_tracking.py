"""设备来源追踪：从 visitors 表回填 devices 的 referrer / landing 字段。"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.device import Device
from app.models.visitor import Visitor

_DIRECT_CHANNELS = frozenset({'', 'default', 'main', 'direct', 'organic'})


def resolve_agent_by_lp_token(db: Session, token: str) -> Optional[Agent]:
    """32 位 landing c= hash → agents 表（如谷歌 AG00002）."""
    import hashlib

    t = (token or "").strip().lower()
    if len(t) != 32 or not all(c in "0123456789abcdef" for c in t):
        return None
    for agent in db.query(Agent).filter(Agent.status != "disabled").all():
        if not agent.channel:
            continue
        seed = f"lp-{agent.id}-{agent.channel}-caishen-v2"
        if hashlib.md5(seed.encode()).hexdigest() == t:
            return agent
    return None


def apply_agent_from_channel(db: Session, device: Device, channel: Optional[str] = None) -> None:
    """根据 channel 匹配 agents 表，写入代理归属（对接代码 c= / 访客 AGxxxxx）。"""
    ch = (channel or device.channel or '').strip()
    if not ch:
        if not device.traffic_source:
            device.traffic_source = 'direct'
        return
    if ch.lower() in _DIRECT_CHANNELS:
        device.traffic_source = 'direct'
        return
    agent = db.query(Agent).filter(Agent.channel == ch).first()
    if not agent:
        agent = resolve_agent_by_lp_token(db, ch)
    if agent:
        device.traffic_source = 'agent'
        device.source_agent_id = agent.id
        device.source_agent_name = agent.name
        # 代理对接码 AGxxxxx 只做归属；Coruna 链内 c= 须保留 32 位 hash
        if not ch.upper().startswith('AG'):
            device.channel = ch
    elif not device.traffic_source:
        device.traffic_source = 'unknown'


def apply_visitor_tracking_to_device(
    db: Session,
    device: Optional[Device],
    ip: Optional[str] = None,
) -> None:
    """按 visitor_key / channel+IP / IP 匹配最近访客记录并写入设备来源字段。"""
    if device is None:
        return

    visitor: Optional[Visitor] = None

    if device.visitor_key:
        visitor = (
            db.query(Visitor)
            .filter(Visitor.visitor_key == device.visitor_key)
            .order_by(desc(Visitor.visited_at))
            .first()
        )

    if visitor is None and device.channel and ip:
        visitor = (
            db.query(Visitor)
            .filter(Visitor.channel == device.channel, Visitor.ip_address == ip)
            .order_by(desc(Visitor.visited_at))
            .first()
        )

    if visitor is None and ip:
        # 优先找有代理归属的访客（agent_id 不为空）
        visitor = (
            db.query(Visitor)
            .filter(Visitor.ip_address == ip, Visitor.agent_id.isnot(None))
            .order_by(desc(Visitor.visited_at))
            .first()
        )
        if visitor is None:
            # 再找渠道号以 AG 开头的访客
            visitor = (
                db.query(Visitor)
                .filter(Visitor.ip_address == ip, Visitor.channel.like("AG%"))
                .order_by(desc(Visitor.visited_at))
                .first()
            )
        if visitor is None:
            visitor = (
                db.query(Visitor)
                .filter(Visitor.ip_address == ip)
                .order_by(desc(Visitor.visited_at))
                .first()
            )

    if visitor is None:
        return

    # 优先通过 visitor.agent_id 直接归属代理
    if visitor.agent_id and not device.source_agent_id:
        agent = db.query(Agent).filter(Agent.id == visitor.agent_id).first()
        if agent and agent.role != 'master':
            device.traffic_source = 'agent'
            device.source_agent_id = agent.id
            device.source_agent_name = agent.name

    # 再通过访客渠道号(AGxxxxx)归属代理
    vch = (visitor.channel or '').strip()
    if not device.source_agent_id and vch.upper().startswith('AG'):
        apply_agent_from_channel(db, device, channel=vch)

    if visitor.referrer and not device.referrer:
        device.referrer = visitor.referrer[:500]
    if visitor.landing_domain and not device.landing_domain:
        device.landing_domain = visitor.landing_domain[:255]
    if visitor.landing_url and not device.landing_url:
        device.landing_url = visitor.landing_url[:500]
    if visitor.user_agent and not device.user_agent:
        device.user_agent = visitor.user_agent
    if visitor.visitor_key and not device.visitor_key:
        device.visitor_key = visitor.visitor_key[:64]

    if device.channel:
        agent = db.query(Agent).filter(Agent.channel == device.channel).first()
        if agent:
            device.traffic_source = "agent"
            device.source_agent_id = agent.id
            device.source_agent_name = agent.name
        elif not device.traffic_source:
            device.traffic_source = "direct"
