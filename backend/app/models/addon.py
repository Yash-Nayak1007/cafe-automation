from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, Numeric, String
from app.extensions import db


class ItemAddonGroup(db.Model):
    __tablename__ = "item_addon_groups"

    item_id = db.Column(
        db.Integer,
        ForeignKey("menu_items.item_id", ondelete="CASCADE"),
        primary_key=True,
    )
    group_id = db.Column(
        db.Integer,
        ForeignKey("addon_groups.group_id", ondelete="CASCADE"),
        primary_key=True,
    )


class AddonGroup(db.Model):
    __tablename__ = "addon_groups"
    __table_args__ = (
        CheckConstraint("min_select >= 0", name="ck_addon_groups_min_select"),
        CheckConstraint("max_select >= min_select", name="ck_addon_groups_max_ge_min"),
    )

    group_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = db.Column(String(120), nullable=False)
    min_select = db.Column(Integer, nullable=False, default=0, server_default="0")
    max_select = db.Column(Integer, nullable=False, default=1, server_default="1")

    cafe = db.relationship("Cafe", back_populates="addon_groups")
    addons = db.relationship(
        "Addon",
        back_populates="group",
        cascade="all, delete-orphan",
        order_by="Addon.addon_id",
    )
    menu_items = db.relationship(
        "MenuItem",
        secondary="item_addon_groups",
        back_populates="addon_groups",
    )

    def to_dict(self, include_addons: bool = True) -> dict:
        data = {
            "group_id": self.group_id,
            "cafe_id": self.cafe_id,
            "name": self.name,
            "min_select": self.min_select,
            "max_select": self.max_select,
        }
        if include_addons:
            data["addons"] = [addon.to_dict() for addon in self.addons]
        return data


class Addon(db.Model):
    __tablename__ = "addons"

    addon_id = db.Column(db.Integer, primary_key=True)
    group_id = db.Column(
        db.Integer,
        ForeignKey("addon_groups.group_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = db.Column(String(120), nullable=False)
    price = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    is_available = db.Column(Boolean, nullable=False, default=True, server_default=db.true())

    group = db.relationship("AddonGroup", back_populates="addons")

    def to_dict(self) -> dict:
        return {
            "addon_id": self.addon_id,
            "group_id": self.group_id,
            "name": self.name,
            "price": float(self.price) if self.price is not None else 0.0,
            "is_available": self.is_available,
        }
