from sqlalchemy import Column, Integer, String, Text, BigInteger, DateTime, ForeignKey, func
from app.models.base import Base


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id = Column(Integer, ForeignKey("devices.id"), nullable=False)
    event_type = Column(String(100), nullable=False, index=True, comment="事件类型et")
    event_uuid = Column(String(255), nullable=True, comment="事件ID id")
    description = Column(Text, nullable=True, comment="描述desc")
    bundle_id = Column(String(255), nullable=True, comment="bundleID")
    context_json = Column(Text, nullable=True, comment="上下文ctx JSON")
    event_timestamp = Column(BigInteger, nullable=True, comment="事件毫秒时间戳tm")
    channel = Column(String(255), nullable=True, comment="渠道c")
    platform_version = Column(String(50), nullable=True, comment="系统版本pv")
    platform_name = Column(String(100), nullable=True, comment="平台名pn")
    device_model = Column(String(100), nullable=True, comment="设备型号m")
    device_udid = Column(String(255), nullable=True, comment="设备UDID u")
    device_id_d = Column(String(255), nullable=True, comment="硬件序列号 d")
    session_id = Column(String(255), nullable=True, comment="会话标识 s")
    device_id_f = Column(String(255), nullable=True, comment="设备标识码 f")
    # 扩展透传字段（HAR 中每个事件都有）
    exp = Column(String(50), nullable=True, comment="exp字段 (experiment/expiry)")
    ex = Column(Integer, nullable=True, comment="ex字段 (execution flag)")
    d2 = Column(String(255), nullable=True, comment="替代会话标识 d2")
    d3 = Column(String(255), nullable=True, comment="替代UDID d3")
    sbu = Column(String(255), nullable=True, comment="会话启动UUID sbu")
    lhu = Column(String(255), nullable=True, comment="本地硬件UUID lhu")
    created_at = Column(DateTime, server_default=func.now())
