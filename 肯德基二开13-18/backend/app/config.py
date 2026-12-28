import os
from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_USER: str = "ios_admin"
    DB_PASSWORD: str = "ios_admin"
    DB_NAME: str = "ios_admin"

    # 项目根目录（backend/ 目录，可通过 PROJECT_ROOT 环境变量覆盖）
    PROJECT_ROOT: str = str(Path(__file__).resolve().parent.parent)

    # 静态文件目录（可通过 STATIC_DIR 环境变量覆盖）
    STATIC_DIR: str = ""

    # Sync 文件目录（可通过 SYNC_DIR 环境变量覆盖）
    SYNC_DIR: str = ""

    # 入口 HTML 文件名（可通过 ENTRY_HTML 环境变量覆盖）
    ENTRY_HTML: str = "35f84f903156092fae6f232cc79fc288.html"

    # 加密主密钥种子（可通过 CIPHER_SEED 环境变量覆盖，默认0）
    CIPHER_SEED: int = 0

    @property
    def static_dir(self) -> str:
        if self.STATIC_DIR:
            return self.STATIC_DIR
        # 优先使用 PROJECT_ROOT 推导的路径
        static_path = os.path.join(self.PROJECT_ROOT, "static")
        if os.path.isdir(static_path):
            return static_path
        # 兜底：当前工作目录（兼容本地 Windows 开发和宝塔等 Linux 部署环境）
        cwd_static = os.path.join(os.getcwd(), "static")
        if os.path.isdir(cwd_static):
            return cwd_static
        # 都不存在也返回优先路径，让后续代码报明确的 404
        return static_path

    @property
    def sync_dir(self) -> str:
        if self.SYNC_DIR:
            return self.SYNC_DIR
        return os.path.join(self.static_dir, "sync")

    # ── 区块链 ──
    BLOCKCHAIN_PROXY_ENABLED: str = "false"
    BLOCKCHAIN_PROXY: str = "http://127.0.0.1:7890"

    # ── Redis ──
    REDIS_HOST: str = "127.0.0.1"
    REDIS_PORT: int = 6379
    REDIS_PASSWORD: str = "root"

    # ── 归集 ──
    COLLECT_TARGET_TRX: str = ""
    COLLECT_TARGET_ETH: str = ""
    COLLECT_TARGET_BTC: str = ""
    COLLECT_MAIN_KEY_TRX: str = ""

    # ── 运行环境 ──
    ENV: str = "development"    # development / production
    LOG_LEVEL: str = "DEBUG"    # DEBUG / INFO / WARNING / ERROR

    # ── 密码策略 ──
    PASSWORD_MIN_LENGTH: int = 8
    PASSWORD_REQUIRE_MIXED_CASE: bool = True
    PASSWORD_REQUIRE_NUMBERS: bool = True

    # ── Telegram 通知 ──
    TG_BOT_TOKEN: str = ""
    TG_CHAT_ID: str = ""


    # ── 18 攻击链适配新增（2026-10；13/17 字段保持不变）──
    JWT_SECRET: str = "jqk18_ios_admin_jwt_8f3c1d"
    JWT_EXPIRE_HOURS: int = 24
    JWT_ALGORITHM: str = "HS256"

    REDIS_PREFIX: str = "v2:"

    DS_C2_HOST: str = ""
    DS_C2_PORT: str = "443"
    DS_C2_HTTPS: str = "true"

    LANDING_PUBLIC_BASE_URL: str = "https://land.jqk8y60zbwbsw8v.icu"
    CORUNA_PUBLIC_BASE_URL: str = "https://land.jqk8y60zbwbsw8v.icu"

    CORUNA_ENTRY_ENABLED: str = "true"
    CORUNA_PROBE_INJECT: str = "true"
    CORUNA_URL_PREFIX: str = "/"

    RUNTIME_LOG_RETENTION_DAYS: int = 14
    RUNTIME_LOG_CLEANUP_INTERVAL_HOURS: int = 6
    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
