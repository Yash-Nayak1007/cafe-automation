from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Cafe(db.Model):
    __tablename__ = "cafes"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending_approval', 'active', 'suspended', 'rejected', 'deleted')",
            name="ck_cafes_status",
        ),
    )

    cafe_id = db.Column(db.Integer, primary_key=True)
    food_court_id = db.Column(
        db.Integer,
        ForeignKey("food_courts.food_court_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name = db.Column(String(150), nullable=False)
    slug = db.Column(String(150), unique=True, nullable=False, index=True)
    owner_name = db.Column(String(150), nullable=False)
    phone = db.Column(String(30), nullable=True)
    email = db.Column(String(255), nullable=True)
    address = db.Column(Text, nullable=True)
    cuisine = db.Column(String(120), nullable=True)
    logo_url = db.Column(String(500), nullable=True)
    currency = db.Column(String(10), nullable=False, default="INR", server_default="INR")
    tax_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("5.00"), server_default="5.00"
    )
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    is_open = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    status = db.Column(String(30), nullable=False, default="active", server_default="active")
    block_customer_orders = db.Column(
        Boolean, nullable=False, default=False, server_default=db.false()
    )
    suspended_at = db.Column(DateTime(timezone=True), nullable=True)
    suspension_reason = db.Column(Text, nullable=True)
    deleted_at = db.Column(DateTime(timezone=True), nullable=True)
    retention_until = db.Column(DateTime(timezone=True), nullable=True)
    approved_at = db.Column(DateTime(timezone=True), nullable=True)
    approved_by = db.Column(Integer, nullable=True)
    feature_overrides = db.Column(db.JSON, nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    food_court = db.relationship("FoodCourt", back_populates="stalls")
    tables = db.relationship(
        "CafeTable",
        back_populates="cafe",
        cascade="all, delete-orphan",
        order_by="CafeTable.table_id",
    )
    users = db.relationship("User", back_populates="cafe", cascade="all, delete-orphan")
    categories = db.relationship("Category", back_populates="cafe", cascade="all, delete-orphan")
    menu_items = db.relationship("MenuItem", back_populates="cafe", cascade="all, delete-orphan")
    addon_groups = db.relationship("AddonGroup", back_populates="cafe", cascade="all, delete-orphan")
    discounts = db.relationship("Discount", back_populates="cafe", cascade="all, delete-orphan")
    orders = db.relationship("Order", back_populates="cafe", cascade="all, delete-orphan")
    subscriptions = db.relationship(
        "Subscription",
        back_populates="cafe",
        cascade="all, delete-orphan",
        order_by="Subscription.subscription_id.desc()",
    )
    invoices = db.relationship(
        "Invoice",
        back_populates="cafe",
        cascade="all, delete-orphan",
        order_by="Invoice.created_at.desc()",
    )
    notes = db.relationship(
        "CafeNote",
        back_populates="cafe",
        cascade="all, delete-orphan",
        order_by="CafeNote.created_at.desc()",
    )
    tickets = db.relationship(
        "SupportTicket",
        back_populates="cafe",
        cascade="all, delete-orphan",
        order_by="SupportTicket.created_at.desc()",
    )

    def to_dict(self) -> dict:
        return {
            "cafe_id": self.cafe_id,
            "food_court_id": self.food_court_id,
            "name": self.name,
            "slug": self.slug,
            "owner_name": self.owner_name,
            "phone": self.phone,
            "email": self.email,
            "address": self.address,
            "cuisine": self.cuisine,
            "logo_url": self.logo_url,
            "currency": self.currency,
            "tax_percent": float(self.tax_percent) if self.tax_percent is not None else 0.0,
            "is_active": self.is_active,
            "is_open": self.is_open,
            "status": self.status,
            "block_customer_orders": self.block_customer_orders,
            "suspended_at": self.suspended_at.isoformat() if self.suspended_at else None,
            "suspension_reason": self.suspension_reason,
            "deleted_at": self.deleted_at.isoformat() if self.deleted_at else None,
            "retention_until": self.retention_until.isoformat() if self.retention_until else None,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "feature_overrides": self.feature_overrides or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
