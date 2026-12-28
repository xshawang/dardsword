from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, func
from app.models.base import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    username = Column(String(100), nullable=False, unique=True, comment="用户名")
    password = Column(String(255), nullable=False, comment="密码哈希")
    nickname = Column(String(100), nullable=True, comment="昵称")
    email = Column(String(255), nullable=True, comment="邮箱")
    phone = Column(String(50), nullable=True, comment="手机号")
    avatar = Column(String(500), nullable=True, comment="头像")
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True, comment="角色ID")
    channel = Column(String(255), nullable=True, index=True, comment="数据隔离渠道号")
    status = Column(Integer, default=1, comment="状态 1正常 0禁用")
    can_view_mnemonic = Column(Integer, default=0, comment="是否可查看完整助记词 1是 0否")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
