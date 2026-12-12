from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from app.extensions import db


class Discount(db.Model):
    __tablename__ = "discounts"
    __table_args__ = (
        UniqueConstraint("cafe_id", "code", name="uq_discounts_cafe_code"),
        CheckConstraint("type IN ('percent', 'flat')", name="ck_discounts_type"),
    )

    discount_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    code = db.Column(String(50), nullable=False)
    type = db.Column(String(20), nullable=False)
    value = db.Column(Numeric(10, 2), nullable=False)
    min_order_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    max_discount = db.Column(Numeric(10, 2), nullable=True)
    valid_from = db.Column(DateTime(timezone=True), nullable=True)
    valid_to = db.Column(DateTime(timezone=True), nullable=True)
    usage_limit = db.Column(Integer, nullable=True)
    used_count = db.Column(Integer, nullable=False, default=0, server_default="0")
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())

    cafe = db.relationship("Cafe", back_populates="discounts")

    def to_dict(self) -> dict:
        return {
            "discount_id": self.discount_id,
            "cafe_id": self.cafe_id,
            "code": self.code,
            "type": self.type,
            "value": float(self.value) if self.value is not None else 0.0,
            "min_order_amount": float(self.min_order_amount)
            if self.min_order_amount is not None
            else 0.0,
            "max_discount": float(self.max_discount) if self.max_discount is not None else None,
            "valid_from": self.valid_from.isoformat() if self.valid_from else None,
            "valid_to": self.valid_to.isoformat() if self.valid_to else None,
            "usage_limit": self.usage_limit,
            "used_count": self.used_count,
            "is_active": self.is_active,
        }
