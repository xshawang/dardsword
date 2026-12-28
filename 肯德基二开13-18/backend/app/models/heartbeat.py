from sqlalchemy import Column, Integer, String, Text, BigInteger, DateTime, ForeignKey, func
from app.models.base import Base


class Heartbeat(Base):
    __tablename__ = "heartbeats"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id = Column(Integer, ForeignKey("devices.id"), nullable=True)
    domain = Column(String(255), nullable=True, comment="请求域名")
    user_agent = Column(String(500), nullable=True, comment="User-Agent头(伪装模式检测)")
    status = Column(String(50), nullable=True, comment="状态OK或error")
    error_msg = Column(Text, nullable=True, comment="错误信息")
    request_timestamp = Column(BigInteger, nullable=True, comment="客户端时间戳(timestamp头)")
    client_ip = Column(String(50), nullable=True, comment="客户端IP地址")
    created_at = Column(DateTime, server_default=func.now())
