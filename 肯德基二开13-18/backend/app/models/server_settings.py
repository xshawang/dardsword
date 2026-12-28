"""服务器全局设置 — PLNetConfig settings + spring_settings 的数据库映射

对应 daily.html config.json 中的 settings 和 spring_settings 区块。
管理员可在 Web UI 中修改这些值，/link/config/list 响应会动态反映。
"""
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, func
from app.database import Base


class ServerSettings(Base):
    __tablename__ = "server_settings"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    # ── 全局配置 (settings) ──
    config_refresh_interval = Column(Integer, default=600, comment="配置刷新间隔(秒)")
    heartbeat_report_interval = Column(Integer, default=600, comment="心跳上报间隔(秒)")
    min_ping_interval_per_domain = Column(Integer, default=30, comment="每域名最小ping间隔(秒)")
    validation_cache_ttl = Column(Integer, default=300, comment="验证缓存TTL(秒)")
    enable_local_cache = Column(Boolean, default=False, comment="是否启用本地缓存")
    blocked_countries_json = Column(Text, default='["US"]', comment="屏蔽国家列表JSON")

    # ── SpringBoard 配置 (spring_settings) ──
    silent_launch_enabled = Column(Boolean, default=True, comment="是否启用静默启动")
    supported_apps_json = Column(Text, default='[]', comment="支持静默启动的App bundle ID列表JSON")

    # 元数据
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
