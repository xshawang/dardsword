from sqlalchemy import Column, Integer, String, Text, DateTime, func
from app.models.base import Base


class Log(Base):
    __tablename__ = "logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, nullable=True, comment="用户ID")
    action = Column(String(255), nullable=True, comment="操作")
    ip = Column(String(100), nullable=True, comment="IP地址")
    content = Column(Text, nullable=True, comment="内容")
    created_at = Column(DateTime, server_default=func.now())
