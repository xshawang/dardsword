from sqlalchemy import Column, Integer, String, DateTime, func
from app.models.base import Base


class Menu(Base):
    __tablename__ = "menus"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    parent_id = Column(Integer, default=0, comment="父菜单ID")
    name = Column(String(100), nullable=False, comment="菜单名")
    path = Column(String(255), nullable=True, comment="路由路径")
    component = Column(String(255), nullable=True, comment="组件路径")
    icon = Column(String(100), nullable=True, comment="图标")
    sort = Column(Integer, default=0, comment="排序")
    status = Column(Integer, default=1, comment="状态 1正常 0禁用")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
