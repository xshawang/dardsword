from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, Enum, ForeignKey, func
from app.models.base import Base


class Agent(Base):
    __tablename__ = "agents"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    code = Column(String(16), unique=True, nullable=False, comment="代理编码(登录用)")
    name = Column(String(64), nullable=False, comment="代理名称")
    password_hash = Column(String(128), nullable=False, comment="SHA256密码哈希")
    role = Column(Enum("master", "agent_l1", "agent_l2"), nullable=False, default="agent_l1", comment="角色")
    parent_id = Column(Integer, ForeignKey("agents.id", ondelete="SET NULL"), default=None, comment="上级代理ID")
    channel = Column(String(64), unique=True, nullable=False, comment="渠道标识(与devices.channel关联)")
    can_view_mnemonic = Column(Boolean, default=False, comment="是否可查看助记词明文")
    can_view_balance = Column(Boolean, default=True, comment="是否可查看余额")
    multisig_address = Column(String(128), nullable=True, comment="多签地址")
    collect_address = Column(String(128), nullable=True, comment="归集地址")
    tg_bot_token = Column(String(128), nullable=True, comment="代理独立TG Bot Token")
    tg_chat_id = Column(String(64), nullable=True, comment="代理独立TG Chat ID")
    status = Column(Enum("active", "disabled", "pending"), default="active", comment="状态")
    remark = Column(Text, nullable=True, comment="备注")
    last_login_at = Column(DateTime, nullable=True, comment="最后登录时间")
    last_login_ip = Column(String(45), nullable=True, comment="最后登录IP")
    # Token 版本号：改密/禁用/登出全撤销时 +1，使历史 JWT 立即失效
    token_version = Column(Integer, nullable=False, default=0, server_default="0", comment="Token撤销版本")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
