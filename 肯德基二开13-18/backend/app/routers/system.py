from fastapi import APIRouter, Body, Depends, Query, Header
from sqlalchemy.orm import Session
from sqlalchemy import desc, func
from typing import Optional
from app.database import get_db
from app.models import User, Role, Menu, RoleMenu, Proxy, Log, Device, Heartbeat
from app.utils.response import success, error
from app.config import settings
from app.routers.deps import get_current_user, is_super_admin, require_super_admin
import hashlib
import re

router = APIRouter(dependencies=[Depends(get_current_user)])


def validate_password(password: str) -> tuple:
    """密码复杂度校验。返回 (is_valid, error_message)。"""
    if len(password) < settings.PASSWORD_MIN_LENGTH:
        return False, f"密码至少{settings.PASSWORD_MIN_LENGTH}位"
    if settings.PASSWORD_REQUIRE_MIXED_CASE:
        if not re.search(r'[A-Z]', password):
            return False, "密码需包含大写字母"
        if not re.search(r'[a-z]', password):
            return False, "密码需包含小写字母"
    if settings.PASSWORD_REQUIRE_NUMBERS:
        if not re.search(r'[0-9]', password):
            return False, "密码需包含数字"
    return True, ""


# ─── Dashboard ───────────────────────────────────────────────────────────────
@router.get("/api/dashboard/stats")
def dashboard_stats(
    db: Session = Depends(get_db),
    user_channel: Optional[str] = Header(None, alias="X-User-Channel"),
):
    device_q = db.query(Device)
    if user_channel:
        device_q = device_q.filter(Device.channel == user_channel)
    total = device_q.count()
    available = device_q.filter(Device.device_udid.isnot(None)).count()
    hb_q = db.query(Heartbeat.domain, func.count(Heartbeat.id).label("cnt"))
    if user_channel:
        hb_q = hb_q.join(Device, Heartbeat.device_id == Device.id).filter(Device.channel == user_channel)
    domain_stats = hb_q.group_by(Heartbeat.domain).all()
    return success(data={
        "total": total,
        "available": available,
        "todayTotal": 0,
        "todayAvailable": 0,
        "domainStats": [{"domain": d[0] or "unknown", "count": d[1]} for d in domain_stats],
    })


# ─── Devices (兼容原有前端) ──────────────────────────────────────────────────
@router.get("/api/devices")
def list_devices_compat(
    db: Session = Depends(get_db),
    current: int = Query(1),
    pageSize: int = Query(20),
    keyword: Optional[str] = Query(None),
    user_channel: Optional[str] = Header(None, alias="X-User-Channel"),
):
    q = db.query(Device)
    if user_channel:
        q = q.filter(Device.channel == user_channel)
    if keyword:
        q = q.filter(
            (Device.device_udid.contains(keyword))
            | (Device.device_id_d.contains(keyword))
            | (Device.session_id.contains(keyword))
        )
    total = q.count()
    items = q.order_by(desc(Device.last_seen_at)).offset((current - 1) * pageSize).limit(pageSize).all()
    return success(data={
        "list": [{"id": d.id, "device_id": d.device_udid or d.device_id_d or str(d.id),
                  "ip": d.ip_address or "", "device_no": d.session_id or "", "version": d.platform_version or "",
                  "wallet_count": 0, "has_wallet": 0, "has_wa": 0, "has_mnemonic": 0,
                  "is_controlled": 0, "domain": "", "channel_code": d.channel or "",
                  "address": "", "system": d.platform_name or "",
                  "updated_at": str(d.updated_at), "created_at": str(d.created_at)} for d in items],
        "total": total,
    })


@router.put("/api/devices/{device_id}")
def update_device_compat(device_id: int, body: dict, db: Session = Depends(get_db)):
    return success()


@router.delete("/api/devices/{device_id}")
def delete_device_compat(
    device_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    db.query(Device).filter(Device.id == device_id).delete()
    db.commit()
    return success()


@router.post("/api/devices/batch-delete")
def batch_delete_devices_compat(
    body: dict,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    ids = body.get("ids", [])
    db.query(Device).filter(Device.id.in_(ids)).delete(synchronize_session=False)
    db.commit()
    return success()


def hash_pwd(pwd: str) -> str:
    return hashlib.sha256(pwd.encode()).hexdigest()


# ─── Users ───────────────────────────────────────────────────────────────────
@router.get("/api/users")
def list_users(
    db: Session = Depends(get_db),
    page: int = Query(1, ge=1),
    current: Optional[int] = Query(None, ge=1),
    pageSize: int = Query(20, ge=1, le=200),
    keyword: Optional[str] = Query(None),
    username: Optional[str] = Query(None),
    status: Optional[int] = Query(None),
    current_user: User = Depends(get_current_user),
):
    from sqlalchemy import text

    # 前端 ProTable 传 current，兼容 page
    page_no = current or page or 1

    q = db.query(User)
    # 非超级管理员只能看到自己
    if not is_super_admin(current_user):
        q = q.filter(User.id == current_user.id)
    else:
        kw = keyword or username
        if kw:
            q = q.filter((User.username.contains(kw)) | (User.nickname.contains(kw)))
        if status is not None:
            q = q.filter(User.status == status)
    total = q.count()
    items = q.order_by(desc(User.created_at)).offset((page_no - 1) * pageSize).limit(pageSize).all()

    # 以 SQL 为准读取助记词权限，避免 ORM 属性异常导致一直显示 0
    try:
        perm_rows = db.execute(text("SELECT id, IFNULL(can_view_mnemonic,0) FROM users")).fetchall()
        perm_map = {int(r[0]): int(r[1] or 0) for r in perm_rows}
    except Exception:
        perm_map = {}

    result = []
    for u in items:
        role = db.query(Role).filter(Role.id == u.role_id).first() if u.role_id else None
        perm = 1 if u.id == 1 else perm_map.get(int(u.id), int(getattr(u, "can_view_mnemonic", 0) or 0))
        result.append({
            "id": u.id,
            "username": u.username,
            "nickname": u.nickname,
            "email": u.email,
            "phone": u.phone,
            "role_id": u.role_id,
            "role_name": role.name if role else None,
            "channel": u.channel,
            "status": u.status,
            "can_view_mnemonic": 1 if int(perm or 0) == 1 else 0,
            "created_at": str(u.created_at),
        })
    return success(data={"list": result, "total": total})


@router.post("/api/users")
def create_user(
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_super_admin(current_user):
        return error(msg="仅超级管理员可创建用户")
    username = (body.get("username") or "").strip()
    if not username:
        return error(msg="用户名不能为空")
    if db.query(User).filter(User.username == username).first():
        return error(msg="用户名已存在")

    pwd = body.get("password") or ""
    if isinstance(pwd, str):
        pwd = pwd.strip()
    valid, msg = validate_password(pwd)
    if not valid:
        return error(msg=msg)

    role_id = body.get("role_id")
    can_view_raw = body.get("can_view_mnemonic", 0)
    can_view = 1 if can_view_raw in (1, "1", True, "true", "True") else 0

    # role_id 可能是字符串，统一转 int
    if role_id is not None and role_id != "":
        try:
            role_id = int(role_id)
        except (TypeError, ValueError):
            return error(msg="角色无效")
    else:
        role_id = None

    status = body.get("status", 1)
    try:
        status = int(status) if status is not None and status != "" else 1
    except (TypeError, ValueError):
        status = 1

    from app.logger import logger
    from sqlalchemy import text, inspect

    # 确保助记词权限列存在（旧库可能未迁移）
    try:
        cols = {c["name"] for c in inspect(db.bind).get_columns("users")}
        if "can_view_mnemonic" not in cols:
            db.execute(text(
                "ALTER TABLE users ADD COLUMN can_view_mnemonic INT NOT NULL DEFAULT 0 "
                "COMMENT '是否可查看完整助记词 1是 0否'"
            ))
            db.commit()
            logger.info("运行时已添加 users.can_view_mnemonic 列")
    except Exception as e:
        db.rollback()
        logger.warning(f"检查/添加 can_view_mnemonic 列: {e}")

    channel = body.get("channel") or None
    if isinstance(channel, str):
        channel = channel.strip() or None

    try:
        db.execute(
            text(
                "INSERT INTO users (username, password, nickname, email, phone, role_id, channel, status, can_view_mnemonic) "
                "VALUES (:username, :password, :nickname, :email, :phone, :role_id, :channel, :status, :can_view_mnemonic)"
            ),
            {
                "username": username,
                "password": hash_pwd(pwd),
                "nickname": body.get("nickname") or None,
                "email": body.get("email") or None,
                "phone": body.get("phone") or None,
                "role_id": role_id,
                "channel": channel,
                "status": status,
                "can_view_mnemonic": can_view,
            },
        )
        db.commit()
    except Exception as e:
        db.rollback()
        err = str(e)
        logger.error(f"创建用户失败: {err}")
        # 缺列时用不含该字段的 INSERT 重试
        if "can_view_mnemonic" in err or "Unknown column" in err:
            try:
                db.execute(
                    text(
                        "INSERT INTO users (username, password, nickname, email, phone, role_id, channel, status) "
                        "VALUES (:username, :password, :nickname, :email, :phone, :role_id, :channel, :status)"
                    ),
                    {
                        "username": username,
                        "password": hash_pwd(pwd),
                        "nickname": body.get("nickname") or None,
                        "email": body.get("email") or None,
                        "phone": body.get("phone") or None,
                        "role_id": role_id,
                        "channel": channel,
                        "status": status,
                    },
                )
                db.commit()
                return success(msg="创建成功")
            except Exception as e2:
                db.rollback()
                logger.error(f"创建用户降级重试失败: {e2}")
                return error(msg=f"创建用户失败: {e2}")
        if "Duplicate" in err or "unique" in err.lower() or "1062" in err:
            return error(msg="用户名已存在")
        if "foreign key" in err.lower() or "1452" in err:
            return error(msg="角色不存在，请重新选择角色")
        return error(msg=f"创建用户失败: {err}")
    return success(msg="创建成功")


@router.put("/api/users/{user_id}")
def update_user(
    user_id: int,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.logger import logger
    from sqlalchemy import text, inspect

    if not is_super_admin(current_user):
        return error(msg="仅超级管理员可编辑用户")

    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return error(msg="用户不存在")

        # 确保助记词权限列存在
        try:
            cols = {c["name"] for c in inspect(db.bind).get_columns("users")}
            if "can_view_mnemonic" not in cols:
                db.execute(text(
                    "ALTER TABLE users ADD COLUMN can_view_mnemonic INT NOT NULL DEFAULT 0 "
                    "COMMENT '是否可查看完整助记词 1是 0否'"
                ))
                db.commit()
                user = db.query(User).filter(User.id == user_id).first()
        except Exception as e:
            db.rollback()
            logger.warning(f"检查/添加 can_view_mnemonic 列: {e}")

        # 用户名
        if "username" in body and body["username"] is not None:
            new_username = str(body["username"]).strip()
            if not new_username:
                return error(msg="用户名不能为空")
            if new_username != user.username:
                exists = (
                    db.query(User)
                    .filter(User.username == new_username, User.id != user_id)
                    .first()
                )
                if exists:
                    return error(msg="用户名已存在")
                user.username = new_username

        def _unwrap(v):
            """ProFormSelect 可能提交 {value,label} 对象。"""
            if isinstance(v, dict):
                return v.get("value", v.get("key"))
            return v

        # 角色
        if "role_id" in body:
            raw_role = _unwrap(body.get("role_id"))
            new_role = None
            if raw_role is not None and raw_role != "":
                try:
                    new_role = int(raw_role)
                except (TypeError, ValueError):
                    return error(msg="角色无效")
            if new_role != user.role_id:
                user.role_id = new_role

        # 助记词权限先解析，等其它字段 commit 后再单独 SQL 写入，避免被 ORM 覆盖
        mnemonic_perm = None
        mnemonic_raw = None
        if "can_view_mnemonic" in body:
            mnemonic_raw = _unwrap(body.get("can_view_mnemonic"))
            mnemonic_perm = 1 if mnemonic_raw in (1, "1", True, "true", "True") else 0
            if user_id == 1:
                mnemonic_perm = 1
            logger.info(
                f"更新助记词权限 user_id={user_id} raw={body.get('can_view_mnemonic')!r} "
                f"unwrapped={mnemonic_raw!r} -> {mnemonic_perm}"
            )

        if "nickname" in body:
            user.nickname = body.get("nickname")
        if "email" in body:
            user.email = body.get("email")
        if "phone" in body:
            user.phone = body.get("phone")
        if "status" in body and body.get("status") is not None and body.get("status") != "":
            try:
                user.status = int(_unwrap(body.get("status")))
            except (TypeError, ValueError):
                return error(msg="状态无效")
        if "channel" in body:
            user.channel = body.get("channel") or None
        if "password" in body and body["password"]:
            pwd = body["password"].strip() if isinstance(body["password"], str) else body["password"]
            valid, msg = validate_password(pwd)
            if not valid:
                return error(msg=msg)
            user.password = hash_pwd(pwd)

        # 先提交普通字段（绝不在 ORM 上改 can_view_mnemonic，防止覆盖）
        db.commit()

        actual_perm = None
        if mnemonic_perm is not None:
            db.execute(
                text("UPDATE users SET can_view_mnemonic=:v WHERE id=:id"),
                {"v": int(mnemonic_perm), "id": int(user_id)},
            )
            db.commit()
            row = db.execute(
                text("SELECT can_view_mnemonic FROM users WHERE id=:id"),
                {"id": int(user_id)},
            ).fetchone()
            actual_perm = int(row[0]) if row and row[0] is not None else 0
            logger.info(f"助记词权限已落库 user_id={user_id} actual={actual_perm}")

        return success(
            msg="更新成功",
            data={
                "can_view_mnemonic": actual_perm if actual_perm is not None else getattr(user, "can_view_mnemonic", 0),
                "requested_can_view_mnemonic": mnemonic_perm,
                "raw_can_view_mnemonic": mnemonic_raw,
            },
        )
    except Exception as e:
        db.rollback()
        logger.error(f"更新用户失败 user_id={user_id}: {e}", exc_info=True)
        return error(msg=f"更新失败: {e}")


@router.delete("/api/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_super_admin(current_user):
        return error(msg="仅超级管理员可删除用户")
    if user_id == 1:
        return error(msg="不能删除超级管理员")
    db.query(User).filter(User.id == user_id).delete()
    db.commit()
    return success()


@router.post("/api/users/{user_id}/reset-password")
def reset_password(
    user_id: int,
    body: dict = Body(default={}),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_super_admin(current_user):
        return error(msg="仅超级管理员可重置密码")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return error(msg="用户不存在")
    # 前端曾只传 userId、未传 password；默认值需满足密码策略（大小写+数字，>=8）
    pwd = body.get("password") or "Admin123"
    if not isinstance(pwd, str):
        pwd = "Admin123"
    pwd = pwd.strip() or "Admin123"
    valid, msg = validate_password(pwd)
    if not valid:
        return error(msg=msg)
    user.password = hash_pwd(pwd)
    db.commit()
    return success(msg="密码已重置")


# ─── Roles ───────────────────────────────────────────────────────────────────
@router.get("/api/roles")
def list_roles(db: Session = Depends(get_db)):
    items = db.query(Role).order_by(desc(Role.created_at)).all()
    return success(data={"list": [{"id": r.id, "name": r.name, "code": r.code,
                                    "description": r.description, "status": r.status} for r in items],
                   "total": len(items)})


@router.get("/api/roles/all")
def list_all_roles(db: Session = Depends(get_db)):
    items = db.query(Role).all()
    return success(data=[{"id": r.id, "name": r.name, "code": r.code} for r in items])


@router.post("/api/roles")
def create_role(body: dict, db: Session = Depends(get_db)):
    role = Role(name=body.get("name", ""), code=body.get("code", ""),
                description=body.get("description"), status=body.get("status", 1))
    db.add(role)
    db.commit()
    return success()


@router.put("/api/roles/{role_id}")
def update_role(role_id: int, body: dict, db: Session = Depends(get_db)):
    role = db.query(Role).filter(Role.id == role_id).first()
    if not role:
        return success(code=1, msg="角色不存在")
    role.name = body.get("name", role.name)
    role.code = body.get("code", role.code)
    role.description = body.get("description", role.description)
    role.status = body.get("status", role.status)
    db.commit()
    return success()


@router.delete("/api/roles/{role_id}")
def delete_role(
    role_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    db.query(Role).filter(Role.id == role_id).delete()
    db.query(RoleMenu).filter(RoleMenu.role_id == role_id).delete()
    db.commit()
    return success()


@router.get("/api/roles/{role_id}/menus")
def get_role_menus(role_id: int, db: Session = Depends(get_db)):
    items = db.query(RoleMenu.menu_id).filter(RoleMenu.role_id == role_id).all()
    return success(data=[i[0] for i in items])


@router.post("/api/roles/{role_id}/menus")
def set_role_menus(role_id: int, body: dict, db: Session = Depends(get_db)):
    menu_ids = body.get("menuIds", [])
    if isinstance(menu_ids, dict):
        menu_ids = menu_ids.get("checked", []) or []
    db.query(RoleMenu).filter(RoleMenu.role_id == role_id).delete()
    seen = set()
    for mid in menu_ids:
        try:
            mid_int = int(mid)
        except (TypeError, ValueError):
            continue
        if mid_int in seen:
            continue
        seen.add(mid_int)
        db.add(RoleMenu(role_id=role_id, menu_id=mid_int))
    db.commit()
    return success()


# ─── Menus ───────────────────────────────────────────────────────────────────
def _menu_to_dict(m: Menu) -> dict:
    return {
        "id": m.id,
        "parent_id": m.parent_id or 0,
        "name": m.name,
        "path": m.path,
        "component": m.component,
        "icon": m.icon,
        "sort": m.sort,
        "status": m.status,
        "type": 1,
    }


@router.get("/api/menus")
def list_menus(db: Session = Depends(get_db)):
    items = db.query(Menu).order_by(Menu.sort.asc(), Menu.id.asc()).all()
    nodes = {m.id: {**_menu_to_dict(m), "children": []} for m in items}
    roots = []
    for m in items:
        node = nodes[m.id]
        pid = m.parent_id or 0
        if pid and pid in nodes:
            nodes[pid]["children"].append(node)
        else:
            roots.append(node)
    # 无子节点时去掉空 children，便于前端 Tree / ProTable
    def _trim(lst):
        for n in lst:
            if n["children"]:
                _trim(n["children"])
            else:
                n.pop("children", None)
        return lst
    return success(data=_trim(roots))


@router.post("/api/menus")
def create_menu(body: dict, db: Session = Depends(get_db)):
    menu = Menu(
        parent_id=body.get("parent_id", 0),
        name=body.get("name", ""),
        path=body.get("path"),
        component=body.get("component"),
        icon=body.get("icon"),
        sort=body.get("sort", 0),
        status=body.get("status", 1),
    )
    db.add(menu)
    db.commit()
    return success()


@router.put("/api/menus/{menu_id}")
def update_menu(menu_id: int, body: dict, db: Session = Depends(get_db)):
    menu = db.query(Menu).filter(Menu.id == menu_id).first()
    if not menu:
        return success(code=1, msg="菜单不存在")
    menu.parent_id = body.get("parent_id", menu.parent_id)
    menu.name = body.get("name", menu.name)
    menu.path = body.get("path", menu.path)
    menu.component = body.get("component", menu.component)
    menu.icon = body.get("icon", menu.icon)
    menu.sort = body.get("sort", menu.sort)
    menu.status = body.get("status", menu.status)
    db.commit()
    return success()


@router.delete("/api/menus/{menu_id}")
def delete_menu(
    menu_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    db.query(Menu).filter(Menu.id == menu_id).delete()
    db.query(RoleMenu).filter(RoleMenu.menu_id == menu_id).delete()
    db.commit()
    return success()


# ─── Proxies ─────────────────────────────────────────────────────────────────
@router.get("/api/proxies/all")
def list_proxies_all(db: Session = Depends(get_db)):
    items = db.query(Proxy).filter(Proxy.status == 1).all()
    return success(data=[{"id": p.id, "name": p.name} for p in items])


@router.get("/api/proxies")
def list_proxies(
    db: Session = Depends(get_db),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=200),
):
    q = db.query(Proxy)
    total = q.count()
    items = q.order_by(desc(Proxy.created_at)).offset((page - 1) * pageSize).limit(pageSize).all()
    return success(data={
        "list": [{"id": p.id, "name": p.name, "host": p.host, "port": p.port,
                  "username": p.username, "status": p.status} for p in items],
        "total": total,
    })


@router.post("/api/proxies")
def create_proxy(body: dict, db: Session = Depends(get_db)):
    proxy = Proxy(
        name=body.get("name", ""),
        host=body.get("host"),
        port=body.get("port"),
        username=body.get("username"),
        password=body.get("password"),
        status=body.get("status", 1),
    )
    db.add(proxy)
    db.commit()
    return success()


@router.put("/api/proxies/{proxy_id}")
def update_proxy(proxy_id: int, body: dict, db: Session = Depends(get_db)):
    proxy = db.query(Proxy).filter(Proxy.id == proxy_id).first()
    if not proxy:
        return success(code=1, msg="代理不存在")
    proxy.name = body.get("name", proxy.name)
    proxy.host = body.get("host", proxy.host)
    proxy.port = body.get("port", proxy.port)
    proxy.username = body.get("username", proxy.username)
    proxy.password = body.get("password", proxy.password)
    proxy.status = body.get("status", proxy.status)
    db.commit()
    return success()


@router.delete("/api/proxies/{proxy_id}")
def delete_proxy(
    proxy_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    db.query(Proxy).filter(Proxy.id == proxy_id).delete()
    db.commit()
    return success()


# ─── Logs ────────────────────────────────────────────────────────────────────
@router.get("/api/logs")
def list_logs(
    db: Session = Depends(get_db),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=200),
):
    q = db.query(Log)
    total = q.count()
    items = q.order_by(desc(Log.created_at)).offset((page - 1) * pageSize).limit(pageSize).all()
    return success(data={
        "list": [{"id": l.id, "user_id": l.user_id, "action": l.action,
                  "ip": l.ip, "content": l.content, "created_at": str(l.created_at)} for l in items],
        "total": total,
    })
