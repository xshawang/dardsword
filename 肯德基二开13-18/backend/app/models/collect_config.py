"""归集配置表"""
from sqlalchemy import Column, Integer, String, Text, DateTime, func
from app.models.base import Base


class CollectConfig(Base):
    __tablename__ = "collect_config"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    chain = Column(String(10), nullable=False, unique=True, comment="链: TRON/ETH/BSC/BTC")
    chain_label = Column(String(50), nullable=True, comment="链显示名")

    # 主钱包
    main_private_key = Column(Text, nullable=True, comment="主钱包私钥(hex)")
    main_address = Column(String(255), nullable=True, comment="主钱包地址(自动计算)")

    # 归集目标
    collect_target = Column(String(255), nullable=True, comment="归集目标地址")

    # 状态
    enabled = Column(Integer, default=0, comment="是否启用: 0=否 1=是")

    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
