from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, func
from app.models.base import Base


class ApiLog(Base):
    __tablename__ = "api_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id = Column(Integer, ForeignKey("devices.id"), nullable=True)
    endpoint = Column(String(255), nullable=False, comment="接口路径")
    method = Column(String(10), nullable=False, comment="HTTP方法")
    request_encrypted = Column(Text, nullable=True, comment="加密请求体")
    request_decrypted = Column(Text, nullable=True, comment="解密后请求体JSON")
    response_encrypted = Column(Text, nullable=True, comment="加密响应体")
    response_decrypted = Column(Text, nullable=True, comment="解密后响应体JSON")
    timestamp_header = Column(String(50), nullable=True, comment="timestamp头")
    created_at = Column(DateTime, server_default=func.now())
