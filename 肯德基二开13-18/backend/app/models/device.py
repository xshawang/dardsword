from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, func
from app.models.base import Base


class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    # 基础设备标识（所有接口通用）
    device_udid = Column(String(255), nullable=True, index=True, comment="设备UDID (u)")
    device_id_d = Column(String(255), nullable=True, index=True, comment="硬件序列号 (d)")
    device_id_f = Column(String(255), nullable=True, comment="设备标识码 (f)")
    session_id = Column(String(255), nullable=True, index=True, comment="会话标识 (s)")
    device_model = Column(String(255), nullable=True, comment="设备型号 (m)")
    platform_name = Column(String(255), nullable=True, comment="平台名 (pn)")
    platform_version = Column(String(255), nullable=True, comment="系统版本 (pv)")
    channel = Column(String(255), nullable=True, index=True, comment="推广渠道号 (c)")
    ip_address = Column(String(50), nullable=True, comment="客户端最近IP地址")
    # 扩展标识（多接口透传）
    sbu = Column(String(255), nullable=True, comment="会话启动UUID (sbu)")
    lhu = Column(String(255), nullable=True, comment="本地硬件UUID (lhu)")
    device_brand = Column(String(100), nullable=True, comment="品牌/制造商 (b)")
    platform_identifier = Column(String(100), nullable=True, comment="平台标识符 (p, /api/user/get)")
    system_build_json = Column(Text, nullable=True, comment="系统构建信息JSON (i: {b, p})")
    application_json = Column(Text, nullable=True, comment="前台应用信息JSON (application)")
    # 设备指纹（仅 /api/user/avatar/set 上报）
    jbsdk_version = Column(String(50), nullable=True, comment="SDK版本")
    boottime = Column(Integer, nullable=True, comment="启动时间")
    language = Column(String(50), nullable=True, comment="语言")
    carrier_names = Column(Text, nullable=True, comment="运营商列表JSON")
    device_info_json = Column(Text, nullable=True, comment="设备信息JSON")
    device_name = Column(String(255), nullable=True, comment="设备名")
    region_code = Column(String(50), nullable=True, comment="地区码")
    boot_hash = Column(Text, nullable=True, comment="bootHash")
    total_gb = Column(String(50), nullable=True, comment="总容量")
    timezone = Column(String(100), nullable=True, comment="时区")
    device_model_detail = Column(String(255), nullable=True, comment="设备型号详情")
    kern_version = Column(Text, nullable=True, comment="内核版本")
    system_version_json = Column(Text, nullable=True, comment="系统版本JSON")
    machine = Column(String(255), nullable=True, comment="machine")
    build_version = Column(String(255), nullable=True, comment="系统构建版本号")
    source_url = Column(String(500), nullable=True, default="", comment="来源URL")
    agent_channel = Column(String(100), nullable=True, default="", comment="代理渠道")
    first_seen_ip = Column(String(45), nullable=True, default="", comment="首次访问IP")
    region = Column(String(100), nullable=True, default="", comment="地区")
    visit_count = Column(Integer, nullable=True, default=1, comment="访问次数")
    # 时间戳
    last_seen_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    # V2 二开：流量来源识别（direct=主站直接访问 / agent=通过代理对接代码来）
    traffic_source = Column(String(20), nullable=True, index=True, comment="流量来源: direct/agent")
    source_agent_id = Column(Integer, nullable=True, index=True, comment="来源代理ID")
    source_agent_name = Column(String(255), nullable=True, comment="来源代理名称(冗余)")

    # 落地页来源追踪（V2新增，V1没有）
    referrer = Column(String(500), nullable=True, comment="来源URL (document.referrer)")
    landing_domain = Column(String(255), nullable=True, index=True, comment="落地页域名")
    landing_url = Column(String(500), nullable=True, comment="落地页完整URL")
    user_agent = Column(Text, nullable=True, comment="User-Agent")
    visitor_key = Column(String(64), nullable=True, index=True, comment="访客唯一标识")
    first_seen_at = Column(DateTime, server_default=func.now(), comment="首次访问时间")

    # 受控状态
    is_controlled = Column(Boolean, default=False, comment="是否受控")
    controlled_at = Column(DateTime, nullable=True, comment="受控时间")
