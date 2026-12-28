from sqlalchemy import Column, Integer, ForeignKey, DateTime, func
from app.models.base import Base


class RoleMenu(Base):
    __tablename__ = "role_menus"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)
    menu_id = Column(Integer, ForeignKey("menus.id"), nullable=False)
    created_at = Column(DateTime, server_default=func.now())
