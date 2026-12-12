from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Numeric, String, Text, func
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Cafe(db.Model):
    __tablename__ = "cafes"

    cafe_id = db.Column(db.Integer, primary_key=True)
    name = db.Column(String(150), nullable=False)
    slug = db.Column(String(150), unique=True, nullable=False, index=True)
    owner_name = db.Column(String(150), nullable=False)
    phone = db.Column(String(30), nullable=True)
    email = db.Column(String(255), nullable=True)
    address = db.Column(Text, nullable=True)
    currency = db.Column(String(10), nullable=False, default="INR", server_default="INR")
    tax_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("5.00"), server_default="5.00"
    )
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    users = db.relationship("User", back_populates="cafe", cascade="all, delete-orphan")
    categories = db.relationship("Category", back_populates="cafe", cascade="all, delete-orphan")
    menu_items = db.relationship("MenuItem", back_populates="cafe", cascade="all, delete-orphan")
    addon_groups = db.relationship("AddonGroup", back_populates="cafe", cascade="all, delete-orphan")
    discounts = db.relationship("Discount", back_populates="cafe", cascade="all, delete-orphan")
    orders = db.relationship("Order", back_populates="cafe", cascade="all, delete-orphan")

    def to_dict(self) -> dict:
        return {
            "cafe_id": self.cafe_id,
            "name": self.name,
            "slug": self.slug,
            "owner_name": self.owner_name,
            "phone": self.phone,
            "email": self.email,
            "address": self.address,
            "currency": self.currency,
            "tax_percent": float(self.tax_percent) if self.tax_percent is not None else 0.0,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
