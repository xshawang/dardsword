"""载荷管理 Admin API — 管理 payload_configs 表"""
import os
import json
import shutil
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.payload_config import PayloadConfig
from app.config import settings
from app.utils.response import success, error
from app.logger import logger
from app.routers.deps import get_current_user, require_super_admin
from app.models import User

router = APIRouter(
    prefix="/api/admin/payloads",
    tags=["Payloads"],
    dependencies=[Depends(get_current_user)],
)


def _payload_to_dict(p: PayloadConfig) -> dict:
    flags = {}
    if p.flags_json:
        try:
            flags = json.loads(p.flags_json)
        except (json.JSONDecodeError, TypeError):
            pass
    return {
        "id": p.id,
        "target_id": p.target_id,
        "app_name": p.app_name,
        "category": p.category or "inject",
        "filename": p.filename,
        "url_path": p.url_path,
        "sha256": p.sha256,
        "size": p.size,
        "flags": flags,
        "active": p.active,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


@router.get("")
def list_payloads(
    target_id: str = None,
    active: bool = None,
    page: int = 1,
    page_size: int = 50,
    db: Session = Depends(get_db),
):
    """列出所有载荷配置"""
    q = db.query(PayloadConfig)
    if target_id:
        q = q.filter(PayloadConfig.target_id.contains(target_id))
    if active is not None:
        q = q.filter(PayloadConfig.active == active)
    total = q.count()
    items = q.order_by(PayloadConfig.target_id).offset(
        (page - 1) * page_size
    ).limit(page_size).all()
    return success({
        "total": total,
        "list": [_payload_to_dict(p) for p in items],
    })


@router.get("/{payload_id}")
def get_payload(payload_id: int, db: Session = Depends(get_db)):
    """获取单个载荷配置"""
    p = db.query(PayloadConfig).filter(PayloadConfig.id == payload_id).first()
    if not p:
        return error("Payload not found", code=404)
    return success(_payload_to_dict(p))


@router.post("")
def create_payload(
    target_id: str = Form(...),
    app_name: str = Form(""),
    filename: str = Form(...),
    sha256: str = Form(""),
    size: int = Form(0),
    flags_json: str = Form("{}"),
    active: bool = Form(True),
    db: Session = Depends(get_db),
):
    """创建载荷配置"""
    url_path = f"/sync/{filename}"
    p = PayloadConfig(
        target_id=target_id,
        app_name=app_name,
        filename=filename,
        url_path=url_path,
        sha256=sha256,
        size=size,
        flags_json=flags_json,
        active=active,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    logger.info(f"Payload created: id={p.id}, target={target_id}, file={filename}")
    return success(_payload_to_dict(p))


@router.put("/{payload_id}")
def update_payload(
    payload_id: int,
    target_id: str = Form(None),
    app_name: str = Form(None),
    filename: str = Form(None),
    sha256: str = Form(None),
    size: int = Form(None),
    flags_json: str = Form(None),
    active: bool = Form(None),
    db: Session = Depends(get_db),
):
    """更新载荷配置"""
    p = db.query(PayloadConfig).filter(PayloadConfig.id == payload_id).first()
    if not p:
        return error("Payload not found", code=404)
    if target_id is not None:
        p.target_id = target_id
    if app_name is not None:
        p.app_name = app_name
    if filename is not None:
        p.filename = filename
        p.url_path = f"/sync/{filename}"
    if sha256 is not None:
        p.sha256 = sha256
    if size is not None:
        p.size = size
    if flags_json is not None:
        p.flags_json = flags_json
    if active is not None:
        p.active = active
    db.commit()
    db.refresh(p)
    return success(_payload_to_dict(p))


@router.delete("/{payload_id}")
def delete_payload(
    payload_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    """删除载荷配置（不删除文件；仅超级管理员）"""
    p = db.query(PayloadConfig).filter(PayloadConfig.id == payload_id).first()
    if not p:
        return error("Payload not found", code=404)
    db.delete(p)
    db.commit()
    return success(msg="deleted")


@router.post("/upload")
def upload_payload_file(
    target_id: str = Form(...),
    app_name: str = Form(""),
    file: UploadFile = File(...),
    sha256: str = Form(""),
    size: int = Form(0),
    flags_json: str = Form("{}"),
    db: Session = Depends(get_db),
):
    """上传加密 payload 文件到 sync/ 目录并注册配置"""
    if not file.filename:
        return error("No file provided")

    # 安全检查：只允许特定扩展名
    allowed_exts = {".js", ".ts", ".css", ".htm", ".html", ".min.js", ".7z", ".bin", ".json"}
    ext = Path(file.filename).suffix.lower()
    # 处理 .min.js 双扩展名
    if file.filename.endswith(".min.js"):
        ext = ".min.js"
    if ext not in allowed_exts:
        return error(f"File extension '{ext}' not allowed. Allowed: {allowed_exts}")

    # 保存到 sync/ 目录
    dest_path = Path(settings.sync_dir) / file.filename
    try:
        with open(dest_path, "wb") as f:
            while chunk := file.file.read(8192):
                f.write(chunk)
    except Exception as e:
        return error(f"Failed to save file: {e}")

    actual_size = os.path.getsize(dest_path)

    # 注册配置
    url_path = f"/sync/{file.filename}"
    p = PayloadConfig(
        target_id=target_id,
        app_name=app_name,
        filename=file.filename,
        url_path=url_path,
        sha256=sha256,
        size=size or actual_size,
        flags_json=flags_json,
        active=True,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    logger.info(f"Payload uploaded: {file.filename} ({actual_size} bytes) -> target={target_id}")
    return success(_payload_to_dict(p))
