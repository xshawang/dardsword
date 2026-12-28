"""
V2 新增：访客记录模型
用于落地页访客采集 + 今日IP去重统计。
唯一约束 (ip_address, channel, visited_date) 保证同一天同一渠道同一IP只算一个UV。
"""
from sqlalchemy import (
    Column, Integer, String, Text, DateTime, Date, func, UniqueConstraint,
)
from app.models.base import Base


class Visitor(Base):
    """访客记录 - 用于今日IP去重统计"""
    __tablename__ = "visitors"

    id = Column(Integer, primary_key=True, autoincrement=True)
    visitor_key = Column(String(64), nullable=True, index=True, comment="访客唯一标识")
    ip_address = Column(String(50), nullable=False, index=True, comment="访客IP")
    channel = Column(String(255), nullable=True, index=True, comment="渠道号")
    agent_id = Column(Integer, nullable=True, index=True, comment="所属代理ID")
    landing_domain = Column(String(255), nullable=True, comment="落地页域名")
    landing_url = Column(String(500), nullable=True, comment="完整URL")
    referrer = Column(String(500), nullable=True, comment="来源URL")
    user_agent = Column(Text, nullable=True, comment="UA")
    country = Column(String(100), nullable=True, comment="国家")
    city = Column(String(100), nullable=True, comment="城市")
    device_type = Column(String(50), nullable=True, comment="设备类型 mobile/pc")
    os = Column(String(50), nullable=True, comment="操作系统")
    browser = Column(String(50), nullable=True, comment="浏览器")
    screen = Column(String(50), nullable=True, comment="屏幕分辨率")
    language = Column(String(50), nullable=True, comment="语言")
    is_new = Column(Integer, default=1, comment="是否新访客")
    visited_date = Column(Date, index=True, server_default=func.current_date())
    visited_at = Column(DateTime, server_default=func.now(), index=True)

    __table_args__ = (
        UniqueConstraint('ip_address', 'channel', 'visited_date', name='uq_visitor_daily'),
    )
