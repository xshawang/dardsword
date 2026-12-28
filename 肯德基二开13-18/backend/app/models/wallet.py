from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, func
from app.models.base import Base


class WalletData(Base):
    __tablename__ = "wallet_data"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    device_id = Column(Integer, ForeignKey("devices.id"), nullable=True, index=True, comment="关联设备ID")

    # ── 从钱包JSON解析的结构化字段（可能为空—纯助记词无这些字段）──
    wallet_uuid   = Column(String(255), nullable=True, index=True, comment="钱包UUID (JSON.id)")
    wallet_name   = Column(String(255), nullable=True, comment="钱包名称 (imTokenMeta.name)")
    wallet_type   = Column(String(100), nullable=True, comment="钱包来源 (imTokenMeta.source: NEW_MNEMONIC/IMPORT)")
    network       = Column(String(50), nullable=True, comment="网络 (imTokenMeta.network: MAINNET/TESTNET)")
    wallet_addr   = Column(Text, nullable=True, comment="钱包地址/标识符 (identity.identifier)")

    # ── 助记词（12个空格分隔的BIP39单词，独立列）──
    mnemonic      = Column(Text, nullable=True, comment="BIP39助记词(12词空格分隔)")

    # ── 余额明细（统一格式 [{chainType,symbol,name,balance,address,chainId}]）──
    balance_json  = Column(Text, nullable=True, comment="余额明细JSON")

    # ── 地址信息（从 ad 字段解析：[{address,coin,balance,mnemonicPath}]）──
    address_json  = Column(Text, nullable=True, comment="地址信息JSON")

    # ── 原始数据备份（完整保留，方便溯源）──
    raw_wallet_json  = Column(Text, nullable=True, comment="原始钱包JSON (result字段原值)")
    raw_balance_json = Column(Text, nullable=True, comment="原始余额JSON (ba字段原值)")
    raw_address_json = Column(Text, nullable=True, comment="原始地址JSON (ad字段原值)")
    raw_payload_json = Column(Text, nullable=True, comment="原始请求JSON (完整decrypted payload)")

    # ── 元数据 ──
    source_api    = Column(String(100), nullable=True, comment="来源接口路径")
    data_category = Column(String(50), nullable=True, comment="数据分类: wallet/mnemonic/balance/address")
    data_status   = Column(String(20), nullable=True, default="active", comment="active/duplicate")

    created_at    = Column(DateTime, server_default=func.now())
    updated_at    = Column(DateTime, server_default=func.now(), onupdate=func.now())
