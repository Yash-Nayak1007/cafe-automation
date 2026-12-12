from datetime import datetime, time, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    func,
    text,
)
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def evaluate_schedule(
    available_from: time | None,
    available_to: time | None,
    now_time: time | None = None,
) -> tuple[bool, str]:
    """Return (within_schedule, schedule_status) for a menu item's time window."""
    if available_from is None and available_to is None:
        return True, "always_available"

    current = now_time or datetime.now().time()
    if available_from is not None and available_to is not None:
        if available_from <= available_to:
            in_window = available_from <= current <= available_to
        else:
            # Overnight availability window (e.g., 22:00 to 04:00)
            in_window = current >= available_from or current <= available_to
        return in_window, ("available" if in_window else "outside_schedule")

    if available_from is not None:
        in_window = current >= available_from
        return in_window, ("available" if in_window else "outside_schedule")

    in_window = current <= available_to
    return in_window, ("available" if in_window else "outside_schedule")


class MenuItem(db.Model):
    __tablename__ = "menu_items"
    __table_args__ = (
        Index("ix_menu_items_cafe_deleted_avail", "cafe_id", "is_deleted", "is_available"),
    )

    item_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    category_id = db.Column(
        db.Integer,
        ForeignKey("categories.category_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name = db.Column(String(150), nullable=False)
    description = db.Column(Text, nullable=True)
    base_price = db.Column(Numeric(10, 2), nullable=False)
    image_url = db.Column(String(500), nullable=True)
    is_veg = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    is_available = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    is_deleted = db.Column(Boolean, nullable=False, default=False, server_default=db.false())
    prep_time_min = db.Column(Integer, nullable=True, default=10, server_default="10")
    available_from = db.Column(Time, nullable=True)
    available_to = db.Column(Time, nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )
    updated_at = db.Column(
        DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
    )

    cafe = db.relationship("Cafe", back_populates="menu_items")
    category = db.relationship("Category", back_populates="menu_items")
    variants = db.relationship(
        "ItemVariant",
        back_populates="menu_item",
        cascade="all, delete-orphan",
        order_by="ItemVariant.variant_id",
    )
    addon_groups = db.relationship(
        "AddonGroup",
        secondary="item_addon_groups",
        back_populates="menu_items",
        order_by="AddonGroup.group_id",
    )

    def schedule_info(self, now_time: time | None = None) -> dict:
        within_schedule, schedule_status = evaluate_schedule(
            self.available_from, self.available_to, now_time=now_time
        )
        is_orderable = bool(self.is_available and not self.is_deleted and within_schedule)
        if not self.is_available:
            effective_status = "out_of_stock"
        elif not within_schedule:
            effective_status = "outside_schedule"
        else:
            effective_status = "available"
        return {
            "within_schedule": within_schedule,
            "schedule_status": schedule_status,
            "availability_status": effective_status,
            "is_orderable": is_orderable,
        }

    def to_dict(self, include_relations: bool = False, include_schedule: bool = True) -> dict:
        data = {
            "item_id": self.item_id,
            "cafe_id": self.cafe_id,
            "category_id": self.category_id,
            "category_name": self.category.name if self.category else None,
            "name": self.name,
            "description": self.description,
            "base_price": float(self.base_price) if self.base_price is not None else 0.0,
            "image_url": self.image_url,
            "is_veg": self.is_veg,
            "is_available": self.is_available,
            "is_deleted": self.is_deleted,
            "prep_time_min": self.prep_time_min,
            "available_from": self.available_from.strftime("%H:%M:%S")
            if self.available_from
            else None,
            "available_to": self.available_to.strftime("%H:%M:%S")
            if self.available_to
            else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_schedule:
            data.update(self.schedule_info())
        if include_relations:
            data["variants"] = [v.to_dict() for v in self.variants]
            data["addon_groups"] = [g.to_dict(include_addons=True) for g in self.addon_groups]
        return data


Index(
    "uq_menu_items_cafe_lower_name_active",
    MenuItem.cafe_id,
    func.lower(MenuItem.name),
    unique=True,
    postgresql_where=text("is_deleted = false"),
    sqlite_where=text("is_deleted = 0"),
)
