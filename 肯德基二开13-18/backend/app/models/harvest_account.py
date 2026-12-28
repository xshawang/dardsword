from sqlalchemy import Column, DateTime, Integer, String, Text, func

from app.models.base import Base


class HarvestAccount(Base):
    """C10 / exfil 上报的 WhatsApp、Telegram 等账号收割结果"""

    __tablename__ = "harvest_accounts"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    platform = Column(String(32), nullable=False, index=True, comment="whatsapp|telegram|other")
    external_device_id = Column(String(255), nullable=True, index=True, comment="客户端 deviceId")
    device_id = Column(Integer, nullable=True, index=True, comment="关联 devices.id")
    phone = Column(String(64), nullable=True)
    jid = Column(String(128), nullable=True)
    account_label = Column(String(128), nullable=True)
    status = Column(String(64), nullable=True)
    channel = Column(String(64), nullable=True)
    raw_json = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
