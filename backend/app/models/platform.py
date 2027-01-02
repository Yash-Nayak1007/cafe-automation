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


class Plan(db.Model):
    __tablename__ = "plans"

    plan_id = db.Column(db.Integer, primary_key=True)
    name = db.Column(String(100), unique=True, nullable=False)
    slug = db.Column(String(100), unique=True, nullable=False, index=True)
    description = db.Column(Text, nullable=True)
    price_monthly = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    price_yearly = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    limits = db.Column(db.JSON, nullable=False, default=dict)
    feature_flags = db.Column(db.JSON, nullable=False, default=dict)
    trial_days = db.Column(Integer, nullable=False, default=14, server_default="14")
    commission_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    subscriptions = db.relationship(
        "Subscription",
        foreign_keys="Subscription.plan_id",
        back_populates="plan",
    )

    def to_dict(self) -> dict:
        return {
            "plan_id": self.plan_id,
            "name": self.name,
            "slug": self.slug,
            "description": self.description,
            "price_monthly": float(self.price_monthly) if self.price_monthly is not None else 0.0,
            "price_yearly": float(self.price_yearly) if self.price_yearly is not None else 0.0,
            "limits": self.limits or {},
            "feature_flags": self.feature_flags or {},
            "trial_days": self.trial_days,
            "commission_percent": float(self.commission_percent)
            if self.commission_percent is not None
            else 0.0,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Subscription(db.Model):
    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('trial', 'active', 'past_due', 'expired', 'cancelled')",
            name="ck_subscriptions_status",
        ),
        CheckConstraint(
            "billing_cycle IN ('monthly', 'yearly')",
            name="ck_subscriptions_billing_cycle",
        ),
    )

    subscription_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    plan_id = db.Column(
        db.Integer, ForeignKey("plans.plan_id", ondelete="RESTRICT"), nullable=False, index=True
    )
    billing_cycle = db.Column(
        String(20), nullable=False, default="monthly", server_default="monthly"
    )
    status = db.Column(String(20), nullable=False, default="trial", server_default="trial")
    trial_ends_at = db.Column(DateTime(timezone=True), nullable=True)
    current_period_start = db.Column(DateTime(timezone=True), nullable=True)
    current_period_end = db.Column(DateTime(timezone=True), nullable=True)
    grace_until = db.Column(DateTime(timezone=True), nullable=True)
    commission_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    coupon_code = db.Column(String(50), nullable=True)
    discount_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    failed_payment_count = db.Column(Integer, nullable=False, default=0, server_default="0")
    pending_plan_id = db.Column(
        db.Integer,
        ForeignKey("plans.plan_id", name="fk_subscriptions_pending_plan_id", ondelete="SET NULL"),
        nullable=True,
    )
    pending_billing_cycle = db.Column(String(20), nullable=True)
    cancelled_at = db.Column(DateTime(timezone=True), nullable=True)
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

    cafe = db.relationship("Cafe", back_populates="subscriptions")
    plan = db.relationship("Plan", foreign_keys=[plan_id], back_populates="subscriptions")
    pending_plan = db.relationship("Plan", foreign_keys=[pending_plan_id])
    invoices = db.relationship("Invoice", back_populates="subscription")

    def to_dict(self, include_plan: bool = True) -> dict:
        data = {
            "subscription_id": self.subscription_id,
            "cafe_id": self.cafe_id,
            "cafe_name": self.cafe.name if self.cafe else None,
            "plan_id": self.plan_id,
            "billing_cycle": self.billing_cycle,
            "status": self.status,
            "trial_ends_at": self.trial_ends_at.isoformat() if self.trial_ends_at else None,
            "current_period_start": self.current_period_start.isoformat()
            if self.current_period_start
            else None,
            "current_period_end": self.current_period_end.isoformat()
            if self.current_period_end
            else None,
            "grace_until": self.grace_until.isoformat() if self.grace_until else None,
            "commission_percent": float(self.commission_percent)
            if self.commission_percent is not None
            else 0.0,
            "coupon_code": self.coupon_code,
            "discount_percent": float(self.discount_percent)
            if self.discount_percent is not None
            else 0.0,
            "failed_payment_count": self.failed_payment_count,
            "pending_plan_id": self.pending_plan_id,
            "pending_billing_cycle": self.pending_billing_cycle,
            "pending_plan": self.pending_plan.to_dict() if (include_plan and self.pending_plan) else None,
            "cancelled_at": self.cancelled_at.isoformat() if self.cancelled_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_plan and self.plan:
            data["plan"] = self.plan.to_dict()
        return data


class SubscriptionCoupon(db.Model):
    __tablename__ = "subscription_coupons"
    __table_args__ = (
        CheckConstraint("type IN ('percent', 'flat')", name="ck_sub_coupons_type"),
    )

    coupon_id = db.Column(db.Integer, primary_key=True)
    code = db.Column(String(50), unique=True, nullable=False, index=True)
    type = db.Column(String(20), nullable=False)
    value = db.Column(Numeric(10, 2), nullable=False)
    valid_from = db.Column(DateTime(timezone=True), nullable=True)
    valid_to = db.Column(DateTime(timezone=True), nullable=True)
    usage_limit = db.Column(Integer, nullable=True)
    used_count = db.Column(Integer, nullable=False, default=0, server_default="0")
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    def to_dict(self) -> dict:
        return {
            "coupon_id": self.coupon_id,
            "code": self.code,
            "type": self.type,
            "value": float(self.value) if self.value is not None else 0.0,
            "valid_from": self.valid_from.isoformat() if self.valid_from else None,
            "valid_to": self.valid_to.isoformat() if self.valid_to else None,
            "usage_limit": self.usage_limit,
            "used_count": self.used_count,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Invoice(db.Model):
    __tablename__ = "invoices"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'paid', 'failed', 'void')",
            name="ck_invoices_status",
        ),
    )

    invoice_id = db.Column(db.Integer, primary_key=True)
    invoice_number = db.Column(String(50), unique=True, nullable=False, index=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    subscription_id = db.Column(
        db.Integer,
        ForeignKey("subscriptions.subscription_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    plan_id = db.Column(
        db.Integer, ForeignKey("plans.plan_id", ondelete="SET NULL"), nullable=True
    )
    invoice_type = db.Column(
        String(30), nullable=False, default="manual", server_default="manual"
    )
    billing_cycle = db.Column(String(20), nullable=True)
    plan_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    proration_credit = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    commission_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    commission_order_gmv = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    commission_orders_count = db.Column(
        Integer, nullable=False, default=0, server_default="0"
    )
    commission_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    commission_adjustment_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    subtotal = db.Column(Numeric(10, 2), nullable=False)
    discount_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    gst_percent = db.Column(
        Numeric(5, 2), nullable=False, default=Decimal("18.00"), server_default="18.00"
    )
    gst_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    cgst_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    sgst_amount = db.Column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    total_amount = db.Column(Numeric(10, 2), nullable=False)
    currency = db.Column(String(10), nullable=False, default="INR", server_default="INR")
    status = db.Column(String(20), nullable=False, default="pending", server_default="pending")
    coupon_code = db.Column(String(50), nullable=True)
    billing_gstin = db.Column(String(30), nullable=True)
    razorpay_order_id = db.Column(String(100), nullable=True, index=True)
    razorpay_payment_id = db.Column(String(100), nullable=True)
    period_applied_at = db.Column(DateTime(timezone=True), nullable=True)
    paid_at = db.Column(DateTime(timezone=True), nullable=True)
    due_date = db.Column(DateTime(timezone=True), nullable=True)
    notes = db.Column(Text, nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    cafe = db.relationship("Cafe", back_populates="invoices")
    subscription = db.relationship("Subscription", back_populates="invoices")
    plan = db.relationship("Plan")

    def to_dict(self) -> dict:
        plan_amt = float(self.plan_amount) if self.plan_amount is not None else 0.0
        proration_amt = float(self.proration_credit) if self.proration_credit is not None else 0.0
        comm_amt = float(self.commission_amount) if self.commission_amount is not None else 0.0
        comm_adj = (
            float(self.commission_adjustment_amount)
            if self.commission_adjustment_amount is not None
            else 0.0
        )
        comm_pct = float(self.commission_percent) if self.commission_percent is not None else 0.0
        comm_gmv = (
            float(self.commission_order_gmv) if self.commission_order_gmv is not None else 0.0
        )
        comm_count = int(self.commission_orders_count or 0)

        line_items = []
        if plan_amt > 0 or (comm_amt == 0 and proration_amt == 0):
            base_display = plan_amt if plan_amt > 0 else (float(self.subtotal) if self.subtotal is not None else 0.0)
            cycle_label = f" ({self.billing_cycle})" if self.billing_cycle else ""
            line_items.append(
                {
                    "type": "plan",
                    "label": f"{self.plan.name if self.plan else 'Subscription'}{cycle_label}",
                    "amount": base_display,
                }
            )
        if proration_amt > 0:
            line_items.append(
                {
                    "type": "proration_credit",
                    "label": "Unused plan balance credit (proration)",
                    "amount": -proration_amt,
                }
            )
        if comm_amt > 0 or comm_count > 0:
            line_items.append(
                {
                    "type": "commission",
                    "label": f"Online order commission ({comm_pct}% on {comm_count} paid order(s), GMV {comm_gmv:.2f})",
                    "amount": comm_amt,
                }
            )
        if comm_adj > 0:
            line_items.append(
                {
                    "type": "commission_adjustment",
                    "label": "Commission credit for cancelled/refunded orders",
                    "amount": -comm_adj,
                }
            )

        return {
            "invoice_id": self.invoice_id,
            "invoice_number": self.invoice_number,
            "cafe_id": self.cafe_id,
            "cafe_name": self.cafe.name if self.cafe else None,
            "subscription_id": self.subscription_id,
            "plan_id": self.plan_id,
            "plan_name": self.plan.name if self.plan else None,
            "invoice_type": self.invoice_type or "manual",
            "billing_cycle": self.billing_cycle,
            "plan_amount": plan_amt,
            "proration_credit": proration_amt,
            "commission_percent": comm_pct,
            "commission_order_gmv": comm_gmv,
            "commission_orders_count": comm_count,
            "commission_amount": comm_amt,
            "commission_adjustment_amount": comm_adj,
            "line_items": line_items,
            "subtotal": float(self.subtotal) if self.subtotal is not None else 0.0,
            "discount_amount": float(self.discount_amount) if self.discount_amount is not None else 0.0,
            "gst_percent": float(self.gst_percent) if self.gst_percent is not None else 18.0,
            "gst_amount": float(self.gst_amount) if self.gst_amount is not None else 0.0,
            "cgst_amount": float(self.cgst_amount) if self.cgst_amount is not None else 0.0,
            "sgst_amount": float(self.sgst_amount) if self.sgst_amount is not None else 0.0,
            "total_amount": float(self.total_amount) if self.total_amount is not None else 0.0,
            "currency": self.currency,
            "status": self.status,
            "coupon_code": self.coupon_code,
            "billing_gstin": self.billing_gstin,
            "razorpay_order_id": self.razorpay_order_id,
            "razorpay_payment_id": self.razorpay_payment_id,
            "period_applied_at": self.period_applied_at.isoformat() if self.period_applied_at else None,
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "notes": self.notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class AuditLog(db.Model):
    __tablename__ = "audit_logs"

    log_id = db.Column(db.Integer, primary_key=True)
    actor_id = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_email = db.Column(String(255), nullable=True)
    action = db.Column(String(100), nullable=False, index=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="SET NULL"), nullable=True, index=True
    )
    target_type = db.Column(String(50), nullable=True)
    target_id = db.Column(Integer, nullable=True)
    details = db.Column(db.JSON, nullable=True)
    ip_address = db.Column(String(64), nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now(), index=True
    )

    actor = db.relationship("User", foreign_keys=[actor_id])

    def to_dict(self) -> dict:
        return {
            "log_id": self.log_id,
            "actor_id": self.actor_id,
            "actor_email": self.actor_email,
            "actor_name": self.actor.name if self.actor else None,
            "action": self.action,
            "cafe_id": self.cafe_id,
            "target_type": self.target_type,
            "target_id": self.target_id,
            "details": self.details or {},
            "ip_address": self.ip_address,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class LoginHistory(db.Model):
    __tablename__ = "login_histories"

    history_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=True, index=True
    )
    email = db.Column(String(255), nullable=False)
    role = db.Column(String(30), nullable=True)
    cafe_id = db.Column(Integer, nullable=True, index=True)
    success = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    ip_address = db.Column(String(64), nullable=True)
    user_agent = db.Column(String(255), nullable=True)
    failure_reason = db.Column(String(255), nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now(), index=True
    )

    def to_dict(self) -> dict:
        return {
            "history_id": self.history_id,
            "user_id": self.user_id,
            "email": self.email,
            "role": self.role,
            "cafe_id": self.cafe_id,
            "success": self.success,
            "ip_address": self.ip_address,
            "user_agent": self.user_agent,
            "failure_reason": self.failure_reason,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class UserSession(db.Model):
    __tablename__ = "user_sessions"

    session_id = db.Column(db.Integer, primary_key=True)
    jti = db.Column(String(64), unique=True, nullable=False, index=True)
    user_id = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    ip_address = db.Column(String(64), nullable=True)
    user_agent = db.Column(String(255), nullable=True)
    is_revoked = db.Column(Boolean, nullable=False, default=False, server_default=db.false())
    revoked_at = db.Column(DateTime(timezone=True), nullable=True)
    expires_at = db.Column(DateTime(timezone=True), nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )
    last_seen_at = db.Column(DateTime(timezone=True), nullable=True)

    user = db.relationship("User")

    def to_dict(self) -> dict:
        return {
            "session_id": self.session_id,
            "jti": self.jti,
            "user_id": self.user_id,
            "user_email": self.user.email if self.user else None,
            "user_name": self.user.name if self.user else None,
            "user_role": self.user.role if self.user else None,
            "cafe_id": self.user.cafe_id if self.user else None,
            "ip_address": self.ip_address,
            "user_agent": self.user_agent,
            "is_revoked": self.is_revoked,
            "revoked_at": self.revoked_at.isoformat() if self.revoked_at else None,
            "expires_at": self.expires_at.isoformat() if self.expires_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "last_seen_at": self.last_seen_at.isoformat() if self.last_seen_at else None,
        }


class Announcement(db.Model):
    __tablename__ = "announcements"
    __table_args__ = (
        CheckConstraint(
            "severity IN ('info', 'warning', 'critical')",
            name="ck_announcements_severity",
        ),
        CheckConstraint(
            "target_audience IN ('all', 'cafes', 'food_courts', 'staff')",
            name="ck_announcements_target",
        ),
    )

    announcement_id = db.Column(db.Integer, primary_key=True)
    title = db.Column(String(200), nullable=False)
    message = db.Column(Text, nullable=False)
    severity = db.Column(String(20), nullable=False, default="info", server_default="info")
    target_audience = db.Column(String(30), nullable=False, default="all", server_default="all")
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    starts_at = db.Column(DateTime(timezone=True), nullable=True)
    ends_at = db.Column(DateTime(timezone=True), nullable=True)
    created_by = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    def to_dict(self) -> dict:
        return {
            "announcement_id": self.announcement_id,
            "title": self.title,
            "message": self.message,
            "severity": self.severity,
            "target_audience": self.target_audience,
            "is_active": self.is_active,
            "starts_at": self.starts_at.isoformat() if self.starts_at else None,
            "ends_at": self.ends_at.isoformat() if self.ends_at else None,
            "created_by": self.created_by,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class SupportTicket(db.Model):
    __tablename__ = "support_tickets"
    __table_args__ = (
        CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'urgent')",
            name="ck_tickets_priority",
        ),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'resolved', 'closed')",
            name="ck_tickets_status",
        ),
    )

    ticket_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=True, index=True
    )
    food_court_id = db.Column(
        db.Integer,
        ForeignKey("food_courts.food_court_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_by_user_id = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    subject = db.Column(String(200), nullable=False)
    description = db.Column(Text, nullable=False)
    priority = db.Column(String(20), nullable=False, default="medium", server_default="medium")
    status = db.Column(String(20), nullable=False, default="open", server_default="open")
    assigned_to_user_id = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    resolution_notes = db.Column(Text, nullable=True)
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

    cafe = db.relationship("Cafe", back_populates="tickets")

    def to_dict(self) -> dict:
        return {
            "ticket_id": self.ticket_id,
            "cafe_id": self.cafe_id,
            "cafe_name": self.cafe.name if self.cafe else None,
            "food_court_id": self.food_court_id,
            "created_by_user_id": self.created_by_user_id,
            "subject": self.subject,
            "description": self.description,
            "priority": self.priority,
            "status": self.status,
            "assigned_to_user_id": self.assigned_to_user_id,
            "resolution_notes": self.resolution_notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class CafeNote(db.Model):
    __tablename__ = "cafe_notes"

    note_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id = db.Column(
        db.Integer, ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    content = db.Column(Text, nullable=False)
    is_internal = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    cafe = db.relationship("Cafe", back_populates="notes")
    author = db.relationship("User", foreign_keys=[author_id])

    def to_dict(self) -> dict:
        return {
            "note_id": self.note_id,
            "cafe_id": self.cafe_id,
            "author_id": self.author_id,
            "author_name": self.author.name if self.author else None,
            "content": self.content,
            "is_internal": self.is_internal,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class PlatformSetting(db.Model):
    __tablename__ = "platform_settings"

    setting_key = db.Column(String(100), primary_key=True)
    setting_value = db.Column(db.JSON, nullable=False, default=dict)
    updated_by = db.Column(Integer, nullable=True)
    updated_at = db.Column(
        DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
    )

    def to_dict(self) -> dict:
        return {
            "setting_key": self.setting_key,
            "setting_value": self.setting_value,
            "updated_by": self.updated_by,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

