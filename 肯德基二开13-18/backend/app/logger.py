import logging
import os
import sys
from logging.handlers import RotatingFileHandler
from datetime import datetime

LOG_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "logs")
os.makedirs(LOG_DIR, exist_ok=True)

LOG_FORMAT = "%(asctime)s | %(levelname)-8s | %(message)s"
DATE_FORMAT = "%Y-%m-%d %H:%M:%S"

# 日志级别映射
LEVEL_MAP = {
    "DEBUG": logging.DEBUG,
    "INFO": logging.INFO,
    "WARNING": logging.WARNING,
    "ERROR": logging.ERROR,
}


def setup_logging():
    from app.config import settings

    log_level = LEVEL_MAP.get(settings.LOG_LEVEL.upper(), logging.DEBUG)

    logger = logging.getLogger("ios_admin")
    logger.setLevel(logging.DEBUG)  # root logger always DEBUG, handlers control filtering

    if logger.handlers:
        return logger

    # 控制台输出（使用配置的 LOG_LEVEL）
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(log_level)
    console_handler.setFormatter(logging.Formatter(LOG_FORMAT, DATE_FORMAT))
    logger.addHandler(console_handler)

    # 文件输出 (按大小轮转, 单个10MB, 保留5个备份) — 始终 DEBUG
    log_file = os.path.join(LOG_DIR, f"app_{datetime.now().strftime('%Y%m%d')}.log")
    file_handler = RotatingFileHandler(
        log_file, maxBytes=10 * 1024 * 1024, backupCount=5, encoding="utf-8"
    )
    file_handler.setLevel(logging.DEBUG)
    file_handler.setFormatter(logging.Formatter(LOG_FORMAT, DATE_FORMAT))
    logger.addHandler(file_handler)

    # C2 专用日志 — 仅记录真实 C2 数据上报（非 admin API）
    c2_paths = ("/api/user/", "/link/")
    c2_file = os.path.join(LOG_DIR, f"c2_{datetime.now().strftime('%Y%m%d')}.log")
    c2_handler = RotatingFileHandler(
        c2_file, maxBytes=5 * 1024 * 1024, backupCount=3, encoding="utf-8"
    )
    c2_handler.setLevel(logging.INFO)
    c2_handler.setFormatter(logging.Formatter("%(asctime)s | %(message)s", DATE_FORMAT))
    c2_handler.addFilter(lambda r: any(p in r.getMessage() for p in c2_paths))
    logger.addHandler(c2_handler)

    return logger


logger = setup_logging()
c2_logger = logging.getLogger("ios_admin.c2")
