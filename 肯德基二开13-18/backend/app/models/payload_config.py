"""载荷配置模型 — PLNetConfig 的数据库映射

存储可从 /link/config/list 下发给感染设备的 payload 配置。
每个条目对应一个目标 App 或系统进程的注入 dylib。
"""
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, func
from app.database import Base


class PayloadConfig(Base):
    __tablename__ = "payload_configs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    # 目标标识：core(核心模块) / bundle_id / "springboard" / "imagent" / "webclip"
    target_id = Column(String(255), nullable=False, index=True, comment="目标标识(bundle_id或系统标识)")
    # uniqueId: springboard_entries 专用（如 com.meta.webclip）
    unique_id = Column(String(255), nullable=True, comment="springboard_entries 的 uniqueId")
    app_name = Column(String(255), nullable=True, comment="App 名称(人类可读)")
    # 分类
    category = Column(String(50), default="inject", comment="分类: core|system|springboard|inject|social")
    # 是否系统级 payload（始终下发，不受设备 App 列表限制）
    is_system = Column(Boolean, default=False, comment="系统级payload(始终下发)")
    # 排序权重
    sort_order = Column(Integer, default=0, comment="排序权重(越小越靠前)")
    # 文件信息
    filename = Column(String(255), nullable=False, comment="sync/ 目录下的文件名")
    url_path = Column(String(512), nullable=False, comment="完整 URL 路径 /sync/<filename>")
    sha256 = Column(String(64), nullable=True, comment="SHA256 校验值")
    size = Column(Integer, nullable=True, comment="预期文件大小(bytes)")
    # 配置 flags（JSON 字符串）
    flags_json = Column(Text, nullable=True, comment="flags JSON: {cold, daemon, active, ...}")
    # 是否激活下发（数据库级开关）
    active = Column(Boolean, default=True, comment="是否对设备下发此 payload")
    # 元数据
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
