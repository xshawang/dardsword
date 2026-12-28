"""全局设置 Admin API — 管理 PLNetConfig settings + spring_settings"""
import json
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.server_settings import ServerSettings
from app.utils.response import success, error
from app.routers.deps import get_current_user

router = APIRouter(
    prefix="/api/admin/settings",
    tags=["Settings"],
    dependencies=[Depends(get_current_user)],
)


def _get_or_create(db: Session) -> ServerSettings:
    srv = db.query(ServerSettings).first()
    if not srv:
        srv = ServerSettings()
        db.add(srv)
        db.flush()
    return srv


@router.get("")
def get_settings(db: Session = Depends(get_db)):
    srv = _get_or_create(db)
    return success({
        "id": srv.id,
        "config_refresh_interval": srv.config_refresh_interval,
        "heartbeat_report_interval": srv.heartbeat_report_interval,
        "min_ping_interval_per_domain": srv.min_ping_interval_per_domain,
        "validation_cache_ttl": srv.validation_cache_ttl,
        "enable_local_cache": srv.enable_local_cache,
        "blocked_countries": json.loads(srv.blocked_countries_json) if srv.blocked_countries_json else ["US"],
        "silent_launch_enabled": srv.silent_launch_enabled,
        "supported_apps": json.loads(srv.supported_apps_json) if srv.supported_apps_json else [],
    })


@router.put("")
def update_settings(
    config_refresh_interval: int = None,
    heartbeat_report_interval: int = None,
    min_ping_interval_per_domain: int = None,
    validation_cache_ttl: int = None,
    enable_local_cache: bool = None,
    blocked_countries: str = None,
    silent_launch_enabled: bool = None,
    supported_apps: str = None,
    db: Session = Depends(get_db),
):
    srv = _get_or_create(db)
    if config_refresh_interval is not None:
        srv.config_refresh_interval = config_refresh_interval
    if heartbeat_report_interval is not None:
        srv.heartbeat_report_interval = heartbeat_report_interval
    if min_ping_interval_per_domain is not None:
        srv.min_ping_interval_per_domain = min_ping_interval_per_domain
    if validation_cache_ttl is not None:
        srv.validation_cache_ttl = validation_cache_ttl
    if enable_local_cache is not None:
        srv.enable_local_cache = enable_local_cache
    if blocked_countries is not None:
        srv.blocked_countries_json = blocked_countries
    if silent_launch_enabled is not None:
        srv.silent_launch_enabled = silent_launch_enabled
    if supported_apps is not None:
        srv.supported_apps_json = supported_apps
    db.commit()
    db.refresh(srv)
    return success(msg="Settings updated")
