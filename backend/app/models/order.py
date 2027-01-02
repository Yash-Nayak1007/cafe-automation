from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Order(db.Model):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'preparing', 'ready', 'served', 'cancelled')",
            name="ck_orders_status",
        ),
        CheckConstraint(
            "payment_status IN ('pending', 'paid', 'failed', 'refunded')",
            name="ck_orders_payment_status",
        ),
        CheckConstraint(
            "payment_mode IN ('online', 'counter')",
            name="ck_orders_payment_mode",
        ),
        UniqueConstraint("cafe_id", "token_date", "token_no", name="uq_orders_cafe_token_date_no"),
        Index("ix_orders_cafe_status_created", "cafe_id", "status", "created_at"),
    )

    order_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    fc_order_id = db.Column(
        db.Integer,
        ForeignKey("food_court_orders.fc_order_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    table_no = db.Column(String(50), nullable=True)
    token_date = db.Column(Date, nullable=True, index=True)
    token_no = db.Column(Integer, nullable=True)
    token_label = db.Column(String(24), nullable=True, index=True)
    pickup_code = db.Column(String(4), nullable=True)
    payment_mode = db.Column(
        String(20), nullable=False, default="counter", server_default="counter"
    )
    customer_name = db.Column(String(150), nullable=True)
    customer_phone = db.Column(String(30), nullable=True)
    status = db.Column(String(20), nullable=False, default="pending", server_default="pending")
    subtotal = db.Column(Numeric(10, 2), nullable=False)
    discount_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    online_discount_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    discount_code = db.Column(String(50), nullable=True)
    tax = db.Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    total = db.Column(Numeric(10, 2), nullable=False)
    payment_status = db.Column(
        String(20), nullable=False, default="pending", server_default="pending"
    )
    payment_method = db.Column(String(50), nullable=True)
    razorpay_order_id = db.Column(String(100), nullable=True)
    razorpay_payment_id = db.Column(String(100), nullable=True)
    refunded_at = db.Column(DateTime(timezone=True), nullable=True)
    commission_invoice_id = db.Column(
        db.Integer,
        ForeignKey("invoices.invoice_id", name="fk_orders_commission_invoice_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    commission_adjusted_invoice_id = db.Column(
        db.Integer,
        ForeignKey(
            "invoices.invoice_id",
            name="fk_orders_commission_adjusted_invoice_id",
            ondelete="SET NULL",
        ),
        nullable=True,
        index=True,
    )
    ready_at = db.Column(DateTime(timezone=True), nullable=True)
    handed_over_at = db.Column(DateTime(timezone=True), nullable=True)
    handed_over_by = db.Column(
        Integer,
        ForeignKey("users.user_id", name="fk_orders_handed_over_by_users", ondelete="SET NULL"),
        nullable=True,
    )
    pickup_verify_attempts = db.Column(Integer, nullable=False, default=0, server_default="0")
    pickup_verify_locked_until = db.Column(DateTime(timezone=True), nullable=True)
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

    cafe = db.relationship("Cafe", back_populates="orders")
    food_court_order = db.relationship("FoodCourtOrder", back_populates="sub_orders")
    items = db.relationship(
        "OrderItem",
        back_populates="order",
        cascade="all, delete-orphan",
        order_by="OrderItem.order_item_id",
    )

    def to_dict(self, include_items: bool = True, include_pickup_code: bool = False) -> dict:
        data = {
            "order_id": self.order_id,
            "cafe_id": self.cafe_id,
            "fc_order_id": self.fc_order_id,
            "table_no": self.table_no,
            "token_date": self.token_date.isoformat() if self.token_date else None,
            "token_no": self.token_no,
            "token_label": self.token_label,
            "customer_name": self.customer_name,
            "customer_phone": self.customer_phone,
            "status": self.status,
            "subtotal": float(self.subtotal) if self.subtotal is not None else 0.0,
            "discount_amount": float(self.discount_amount)
            if self.discount_amount is not None
            else 0.0,
            "online_discount_amount": float(self.online_discount_amount)
            if self.online_discount_amount is not None
            else 0.0,
            "discount_code": self.discount_code,
            "tax": float(self.tax) if self.tax is not None else 0.0,
            "total": float(self.total) if self.total is not None else 0.0,
            "payment_status": self.payment_status,
            "payment_method": self.payment_method,
            "payment_mode": self.payment_mode or (
                "online" if self.payment_method == "razorpay" else "counter"
            ),
            "razorpay_order_id": self.razorpay_order_id,
            "razorpay_payment_id": self.razorpay_payment_id,
            "refunded_at": self.refunded_at.isoformat() if self.refunded_at else None,
            "ready_at": self.ready_at.isoformat() if self.ready_at else None,
            "handed_over_at": self.handed_over_at.isoformat() if self.handed_over_at else None,
            "handed_over_by": self.handed_over_by,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_pickup_code:
            data["pickup_code"] = self.pickup_code
        if include_items:
            data["items"] = [item.to_dict() for item in self.items]
        return data


class OrderItem(db.Model):
    __tablename__ = "order_items"

    order_item_id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(
        db.Integer, ForeignKey("orders.order_id", ondelete="CASCADE"), nullable=False, index=True
    )
    item_id = db.Column(
        db.Integer, ForeignKey("menu_items.item_id", ondelete="SET NULL"), nullable=True
    )
    variant_id = db.Column(
        db.Integer, ForeignKey("item_variants.variant_id", ondelete="SET NULL"), nullable=True
    )
    item_name_snapshot = db.Column(String(150), nullable=False)
    variant_snapshot = db.Column(String(100), nullable=True)
    unit_price_snapshot = db.Column(Numeric(10, 2), nullable=False)
    quantity = db.Column(Integer, nullable=False)
    notes = db.Column(Text, nullable=True)

    order = db.relationship("Order", back_populates="items")
    addons = db.relationship(
        "OrderItemAddon",
        back_populates="order_item",
        cascade="all, delete-orphan",
        order_by="OrderItemAddon.id",
    )

    def to_dict(self) -> dict:
        addons_sum = sum(
            (Decimal(str(a.price_snapshot)) for a in self.addons), Decimal("0.00")
        )
        base_unit = Decimal(str(self.unit_price_snapshot or 0))
        effective_unit = base_unit + addons_sum
        line_total = effective_unit * self.quantity
        return {
            "order_item_id": self.order_item_id,
            "order_id": self.order_id,
            "item_id": self.item_id,
            "variant_id": self.variant_id,
            "item_name_snapshot": self.item_name_snapshot,
            "variant_snapshot": self.variant_snapshot,
            "unit_price_snapshot": float(base_unit),
            "addons_total": float(addons_sum),
            "effective_unit_price": float(effective_unit),
            "line_total": float(line_total),
            "quantity": self.quantity,
            "notes": self.notes,
            "addons": [addon.to_dict() for addon in self.addons],
        }


class OrderItemAddon(db.Model):
    __tablename__ = "order_item_addons"

    id = db.Column(db.Integer, primary_key=True)
    order_item_id = db.Column(
        db.Integer,
        ForeignKey("order_items.order_item_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    addon_id = db.Column(
        db.Integer, ForeignKey("addons.addon_id", ondelete="SET NULL"), nullable=True
    )
    name_snapshot = db.Column(String(120), nullable=False)
    price_snapshot = db.Column(Numeric(10, 2), nullable=False)

    order_item = db.relationship("OrderItem", back_populates="addons")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "order_item_id": self.order_item_id,
            "addon_id": self.addon_id,
            "name_snapshot": self.name_snapshot,
            "price_snapshot": float(self.price_snapshot)
            if self.price_snapshot is not None
            else 0.0,
        }
