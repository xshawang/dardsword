from sqlalchemy import Column, Integer, String, Text, DateTime, Index, func
from app.models.base import Base


class AgentLog(Base):
    __tablename__ = "agent_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    agent_id = Column(Integer, nullable=False, index=True, comment="操作人agent.id")
    action = Column(String(64), nullable=False, index=True, comment="操作类型")
    target_type = Column(String(32), nullable=True, comment="目标类型(device/wallet/agent/approval)")
    target_id = Column(String(64), nullable=True, comment="目标ID")
    ip = Column(String(45), nullable=True, comment="操作IP")
    detail = Column(Text, nullable=True, comment="详细信息(JSON)")
    created_at = Column(DateTime, server_default=func.now(), index=True)
