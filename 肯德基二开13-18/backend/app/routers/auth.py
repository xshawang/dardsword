from fastapi import APIRouter, Depends, HTTPException, Header, Request
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, Role, Menu, RoleMenu
from app.utils.response import success
from app.routers.deps import (
    create_admin_token,
    decode_token,
    get_client_ip,
    get_current_user,
    hash_password,
    is_legacy_hash,
    revoke_token,
    verify_password,
)
from collections import defaultdict
import time

router = APIRouter(prefix="/api/auth")

# ── 登录限流（内存版，重启重置）──
_login_attempts: dict[str, list[float]] = defaultdict(list)
MAX_ATTEMPTS = 5        # 5次
ATTEMPT_WINDOW = 300     # 5分钟窗口
LOCKOUT_DURATION = 900   # 15分钟锁定


def _check_login_rate(client_ip: str) -> tuple[bool, str]:
    """登录限流检查。返回 (allowed, message)。"""
    now = time.time()
    attempts = _login_attempts[client_ip]

    # 清理过期记录
    attempts[:] = [t for t in attempts if now - t < ATTEMPT_WINDOW]

    if len(attempts) >= MAX_ATTEMPTS:
        remaining = int(LOCKOUT_DURATION - (now - attempts[0]))
        if remaining > 0:
            return False, f"登录尝试过多，请{remaining}秒后重试"

    attempts.append(now)
    return True, ""


def _user_menu_paths(user: User, db: Session, role=None) -> list:
    """返回当前用户可访问的菜单 path 列表。
    user.id==1 或角色 code 为 admin：全部启用菜单；其余按 role_menus。
    """
    q = db.query(Menu.path).filter(Menu.status == 1, Menu.path.isnot(None), Menu.path != "")
    is_full = user.id == 1 or (role and (role.code or "").lower() in ("admin", "administrator", "super_admin"))
    if not is_full:
        if not user.role_id:
            return []
        q = q.join(RoleMenu, RoleMenu.menu_id == Menu.id).filter(RoleMenu.role_id == user.role_id)
    paths = []
    seen = set()
    for (path,) in q.all():
        if not path or path in seen:
            continue
        seen.add(path)
        paths.append(path)
    return paths


def _user_payload(user: User, db: Session) -> dict:
    role = db.query(Role).filter(Role.id == user.role_id).first() if user.role_id else None
    return {
        "name": user.nickname or user.username,
        "nickname": user.nickname or user.username,
        "avatar": user.avatar or "",
        "access": role.code if role else "admin",
        "userid": user.id,
        "channel": user.channel,
        "can_view_mnemonic": 1 if (user.id == 1 or int(getattr(user, "can_view_mnemonic", 0) or 0) == 1) else 0,
        "is_super_admin": 1 if user.id == 1 else 0,
        "role_id": user.role_id,
        "menus": _user_menu_paths(user, db, role),
    }


@router.post("/login")
def login(body: dict, request: Request, db: Session = Depends(get_db)):
    username = (body.get("username") or body.get("userName") or "").strip()
    password = body.get("password") or ""
    if isinstance(password, str):
        # 仅去掉首尾空白，避免用户复制粘贴带入空格导致失败
        password = password.strip()

    client_ip = get_client_ip(request)
    allowed, msg = _check_login_rate(client_ip)
    if not allowed:
        raise HTTPException(status_code=429, detail=msg)

    if not username or not password:
        raise HTTPException(status_code=401, detail="用户名或密码错误")

    user = db.query(User).filter(User.username == username).first()
    if not user or not verify_password(password, user.password or ""):
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    if user.status != 1:
        raise HTTPException(status_code=403, detail="账户已被禁用")

    # 旧无盐 SHA-256 哈希登录成功后透明升级为 PBKDF2
    if is_legacy_hash(user.password):
        user.password = hash_password(password)
        db.commit()

    token = create_admin_token(user)
    return success(data={
        "token": token,
        "user": {
            "id": user.id,
            "username": user.username,
            "nickname": user.nickname,
            "avatar": user.avatar,
            "role_id": user.role_id,
        }
    })


@router.post("/logout")
def logout(authorization: str = Header(None)):
    if authorization:
        token = authorization[7:] if authorization.startswith("Bearer ") else authorization
        try:
            payload = decode_token(token)
            exp = payload.get("exp")
            if exp is not None:
                # JWT exp 可能是 datetime 或 epoch
                if hasattr(exp, "timestamp"):
                    exp_epoch = int(exp.timestamp())
                else:
                    exp_epoch = int(exp)
                revoke_token(token, exp_epoch)
        except HTTPException:
            pass
    return success()


@router.get("/currentUser")
def current_user(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return success(data=_user_payload(user, db))
