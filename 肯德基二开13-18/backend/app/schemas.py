from pydantic import BaseModel
from typing import Optional, List, Any
from datetime import datetime


# ==================== 通用响应 ====================
class ResponseModel(BaseModel):
    code: int = 0
    msg: str = "success"
    data: Any = None


# ==================== Device（含指纹）====================
class DeviceBase(BaseModel):
    device_udid: Optional[str] = None
    device_id_d: Optional[str] = None
    device_id_f: Optional[str] = None
    session_id: Optional[str] = None
    device_model: Optional[str] = None
    platform_name: Optional[str] = None
    platform_version: Optional[str] = None
    channel: Optional[str] = None
    ip_address: Optional[str] = None
    # 指纹字段
    jbsdk_version: Optional[str] = None
    boottime: Optional[int] = None
    language: Optional[str] = None
    carrier_names: Optional[str] = None
    device_info_json: Optional[str] = None
    device_name: Optional[str] = None
    region_code: Optional[str] = None
    boot_hash: Optional[str] = None
    total_gb: Optional[str] = None
    timezone: Optional[str] = None
    device_model_detail: Optional[str] = None
    kern_version: Optional[str] = None
    system_version_json: Optional[str] = None
    machine: Optional[str] = None


class DeviceCreate(DeviceBase):
    pass


class DeviceOut(DeviceBase):
    id: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ==================== DeviceApp ====================
class DeviceAppOut(BaseModel):
    id: int
    device_id: int
    app_name: Optional[str] = None
    bundle_id: Optional[str] = None
    version: Optional[str] = None
    reported_at: datetime

    class Config:
        from_attributes = True


# ==================== Event ====================
class EventOut(BaseModel):
    id: int
    device_id: int
    event_type: str
    event_uuid: Optional[str] = None
    description: Optional[str] = None
    bundle_id: Optional[str] = None
    context_json: Optional[str] = None
    event_timestamp: Optional[int] = None
    channel: Optional[str] = None
    platform_version: Optional[str] = None
    platform_name: Optional[str] = None
    device_model: Optional[str] = None
    device_udid: Optional[str] = None
    device_id_d: Optional[str] = None
    session_id: Optional[str] = None
    device_id_f: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ==================== ConfigRequest ====================
class ConfigRequestOut(BaseModel):
    id: int
    device_id: Optional[int] = None
    channel: Optional[str] = None
    response_code: Optional[int] = None
    response_msg: Optional[str] = None
    response_data: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ==================== Heartbeat ====================
class HeartbeatOut(BaseModel):
    id: int
    device_id: Optional[int] = None
    domain: Optional[str] = None
    status: Optional[str] = None
    error_msg: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ==================== ApiLog ====================
class ApiLogOut(BaseModel):
    id: int
    device_id: Optional[int] = None
    endpoint: str
    method: str
    request_encrypted: Optional[str] = None
    request_decrypted: Optional[str] = None
    response_encrypted: Optional[str] = None
    response_decrypted: Optional[str] = None
    timestamp_header: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ==================== 列表分页 ====================
class ListResponse(BaseModel):
    total: int
    list: List[Any]
