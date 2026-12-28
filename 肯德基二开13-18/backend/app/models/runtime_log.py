from sqlalchemy import Column, DateTime, Integer, String, Text, func

from app.models.base import Base


class RuntimeLog(Base):
    """后台「实时日志」：中文步骤说明，供运维/代理排查链路."""

    __tablename__ = "runtime_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    module = Column(String(64), nullable=False, index=True, comment="模块名")
    level = Column(String(16), nullable=False, default="INFO", index=True, comment="INFO/SUCCESS/WARN/ERROR")
    step = Column(String(32), nullable=True, comment="步骤标识，如 lp-1 / c2-register")
    message = Column(Text, nullable=False, comment="中文详细说明")
    device_id = Column(Integer, nullable=True, index=True)
    agent_channel = Column(String(64), nullable=True, index=True)
    ip_address = Column(String(64), nullable=True)
    extra_json = Column(Text, nullable=True, comment="附加 JSON")
    created_at = Column(DateTime, server_default=func.now(), index=True)
