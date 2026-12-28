from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, func
from app.models.base import Base


class DeviceApp(Base):
    __tablename__ = "device_apps"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id = Column(Integer, ForeignKey("devices.id"), nullable=False)
    app_name = Column(String(255), nullable=True, comment="应用名a")
    bundle_id = Column(String(255), nullable=True, index=True, comment="Bundle ID b")
    version = Column(String(100), nullable=True, comment="版本号v")
    reported_at = Column(DateTime, server_default=func.now())
