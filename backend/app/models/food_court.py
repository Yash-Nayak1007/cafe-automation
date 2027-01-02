from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)

from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FoodCourt(db.Model):
    __tablename__ = "food_courts"

    food_court_id = db.Column(db.Integer, primary_key=True)
    name = db.Column(String(150), nullable=False)
    slug = db.Column(String(150), unique=True, nullable=False, index=True)
    address = db.Column(Text, nullable=True)
    logo_url = db.Column(String(500), nullable=True)
    contact_phone = db.Column(String(30), nullable=True)
    contact_email = db.Column(String(255), nullable=True)
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    stalls = db.relationship("Cafe", back_populates="food_court")
    tables = db.relationship(
        "FoodCourtTable",
        back_populates="food_court",
        cascade="all, delete-orphan",
        order_by="FoodCourtTable.table_id",
    )
    orders = db.relationship(
        "FoodCourtOrder",
        back_populates="food_court",
        cascade="all, delete-orphan",
        order_by="FoodCourtOrder.created_at.desc()",
    )
    managers = db.relationship("User", back_populates="food_court")

    def to_dict(self, include_stalls: bool = False) -> dict:
        data = {
            "food_court_id": self.food_court_id,
            "name": self.name,
            "slug": self.slug,
            "address": self.address,
            "logo_url": self.logo_url,
            "contact_phone": self.contact_phone,
            "contact_email": self.contact_email,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        if include_stalls:
            data["stalls"] = [
                {
                    "cafe_id": s.cafe_id,
                    "name": s.name,
                    "slug": s.slug,
                    "cuisine": s.cuisine,
                    "logo_url": s.logo_url,
                    "is_active": s.is_active,
                    "is_open": s.is_open,
                    "status": s.status,
                    "currency": s.currency,
                    "tax_percent": float(s.tax_percent) if s.tax_percent is not None else 0.0,
                    "online_payment_available": s.online_payment_available,
                }
                for s in self.stalls
                if s.is_active and s.status != "deleted"
            ]
        return data


class FoodCourtTable(db.Model):
    __tablename__ = "food_court_tables"
    __table_args__ = (
        UniqueConstraint("food_court_id", "table_no", name="uq_food_court_tables_fc_table_no"),
    )

    table_id = db.Column(db.Integer, primary_key=True)
    food_court_id = db.Column(
        db.Integer,
        ForeignKey("food_courts.food_court_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    table_no = db.Column(String(50), nullable=False)
    label = db.Column(String(100), nullable=True)
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    food_court = db.relationship("FoodCourt", back_populates="tables")

    def to_dict(self, frontend_url: str | None = None) -> dict:
        data = {
            "table_id": self.table_id,
            "food_court_id": self.food_court_id,
            "table_no": self.table_no,
            "label": self.label,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        if frontend_url:
            base = frontend_url.rstrip("/")
            data["qr_url"] = f"{base}/fc/{self.food_court_id}?table={self.table_no}"
        return data


class FoodCourtOrder(db.Model):
    __tablename__ = "food_court_orders"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'preparing', 'ready', 'served', 'cancelled')",
            name="ck_food_court_orders_status",
        ),
        CheckConstraint(
            "payment_status IN ('pending', 'paid', 'failed')",
            name="ck_food_court_orders_payment_status",
        ),
        Index("ix_fc_orders_fc_created", "food_court_id", "created_at"),
    )

    fc_order_id = db.Column(db.Integer, primary_key=True)
    food_court_id = db.Column(
        db.Integer,
        ForeignKey("food_courts.food_court_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    table_no = db.Column(String(50), nullable=True)
    customer_name = db.Column(String(150), nullable=True)
    customer_phone = db.Column(String(30), nullable=True)
    subtotal = db.Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    discount_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    tax = db.Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    total = db.Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    payment_status = db.Column(
        String(20), nullable=False, default="pending", server_default="pending"
    )
    payment_method = db.Column(String(50), nullable=True)
    razorpay_order_id = db.Column(String(100), nullable=True)
    razorpay_payment_id = db.Column(String(100), nullable=True)
    status = db.Column(String(20), nullable=False, default="pending", server_default="pending")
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

    food_court = db.relationship("FoodCourt", back_populates="orders")
    sub_orders = db.relationship(
        "Order",
        back_populates="food_court_order",
        order_by="Order.order_id",
    )

    @staticmethod
    def derive_status_from_orders(sub_orders: list) -> str:
        if not sub_orders:
            return "pending"
        statuses = [o.status for o in sub_orders]
        if all(s == "cancelled" for s in statuses):
            return "cancelled"
        active = [s for s in statuses if s != "cancelled"]
        if all(s == "served" for s in active):
            return "served"
        if all(s in {"ready", "served"} for s in active):
            return "ready"
        if any(s in {"preparing", "ready", "served"} for s in active):
            return "preparing"
        return "pending"

    def to_dict(self, include_sub_orders: bool = True, include_pickup_code: bool = False) -> dict:
        derived = self.derive_status_from_orders(self.sub_orders) if self.sub_orders else self.status
        data = {
            "fc_order_id": self.fc_order_id,
            "food_court_id": self.food_court_id,
            "food_court_name": self.food_court.name if self.food_court else None,
            "table_no": self.table_no,
            "customer_name": self.customer_name,
            "customer_phone": self.customer_phone,
            "subtotal": float(self.subtotal) if self.subtotal is not None else 0.0,
            "discount_amount": float(self.discount_amount) if self.discount_amount is not None else 0.0,
            "tax": float(self.tax) if self.tax is not None else 0.0,
            "total": float(self.total) if self.total is not None else 0.0,
            "payment_status": self.payment_status,
            "payment_method": self.payment_method,
            "razorpay_order_id": self.razorpay_order_id,
            "razorpay_payment_id": self.razorpay_payment_id,
            "status": derived,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_sub_orders:
            sub_list = []
            for sub in self.sub_orders:
                sub_dict = sub.to_dict(
                    include_items=True, include_pickup_code=include_pickup_code
                )
                sub_dict["cafe_name"] = sub.cafe.name if sub.cafe else f"Stall #{sub.cafe_id}"
                sub_dict["cafe_slug"] = sub.cafe.slug if sub.cafe else None
                sub_dict["cuisine"] = sub.cafe.cuisine if sub.cafe else None
                sub_dict["currency"] = sub.cafe.currency if sub.cafe else "INR"
                sub_dict["online_payment_available"] = (
                    sub.cafe.online_payment_available if sub.cafe else False
                )
                sub_list.append(sub_dict)
            data["sub_orders"] = sub_list
            data["ready_stalls"] = [
                {
                    "order_id": s["order_id"],
                    "cafe_id": s["cafe_id"],
                    "cafe_name": s["cafe_name"],
                    "token_label": s.get("token_label"),
                }
                for s in sub_list
                if s["status"] == "ready"
            ]
        return data

