from sqlalchemy import Column, Integer, String, DateTime, func
from app.models.base import Base


class Proxy(Base):
    __tablename__ = "proxies"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(100), nullable=False, comment="代理名称")
    host = Column(String(255), nullable=True, comment="代理地址")
    port = Column(Integer, nullable=True, comment="端口")
    username = Column(String(100), nullable=True, comment="用户名")
    password = Column(String(255), nullable=True, comment="密码")
    status = Column(Integer, default=1, comment="状态 1正常 0禁用")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
