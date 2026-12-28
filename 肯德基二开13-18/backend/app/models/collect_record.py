from sqlalchemy import Column, Integer, String, Text, DateTime, func
from app.models.base import Base


class CollectRecord(Base):
    __tablename__ = "collect_records"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    collect_time = Column(DateTime, server_default=func.now(), comment="归集时间")
    chain = Column(String(10), nullable=False, comment="链: TRON/ETH/BSC/BTC")
    from_address = Column(String(255), nullable=False, comment="源地址")
    to_address = Column(String(255), nullable=False, comment="目标地址")
    amount = Column(String(50), nullable=True, comment="金额(字符串避免精度丢失)")
    token_type = Column(String(20), nullable=True, comment="币种: TRX/USDT/ETH/BTC")
    tx_hash = Column(String(255), nullable=True, comment="交易哈希")
    status = Column(String(20), nullable=False, default="pending", comment="pending/success/failed/skipped")
    error_msg = Column(Text, nullable=True, comment="错误信息")
    created_at = Column(DateTime, server_default=func.now())
