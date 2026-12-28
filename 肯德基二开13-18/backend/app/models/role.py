from sqlalchemy import Column, Integer, String, DateTime, func
from app.models.base import Base


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(100), nullable=False, comment="角色名")
    code = Column(String(100), nullable=False, unique=True, comment="角色编码")
    description = Column(String(255), nullable=True, comment="描述")
    status = Column(Integer, default=1, comment="状态 1正常 0禁用")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
