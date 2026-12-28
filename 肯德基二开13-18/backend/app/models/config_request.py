from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, func
from app.models.base import Base


class ConfigRequest(Base):
    __tablename__ = "config_requests"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id = Column(Integer, ForeignKey("devices.id"), nullable=True)
    channel = Column(String(255), nullable=True, comment="渠道channel/c")
    response_code = Column(Integer, nullable=True, comment="响应code")
    response_msg = Column(String(255), nullable=True, comment="响应msg")
    response_data = Column(Text, nullable=True, comment="响应data JSON")
    created_at = Column(DateTime, server_default=func.now())
