from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, func
from app.models.base import Base


class UploadedImage(Base):
    """从 C2 加密流量中提取并解码保存的图片文件"""
    __tablename__ = "uploaded_images"

    id            = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id     = Column(Integer, ForeignKey("devices.id"), nullable=True, index=True, comment="关联设备ID")
    filename      = Column(String(255), nullable=False, comment="存储文件名 (UUID.扩展名)")
    file_path     = Column(String(1024), nullable=False, comment="文件系统路径 (相对路径，Linux/Windows通用)")
    file_size     = Column(Integer, nullable=True, comment="文件大小 (字节)")
    mime_type     = Column(String(50), nullable=True, comment="MIME类型 (image/jpeg, image/png等)")
    source_api    = Column(String(100), nullable=True, comment="来源C2接口路径")
    source_field  = Column(String(100), nullable=True, comment="payload中的字段名")
    thumbnail     = Column(Text, nullable=True, comment="缩略图base64 (小图，可选)")
    created_at    = Column(DateTime, server_default=func.now())
