import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.extensions import db
from app.models.cafe import Cafe
from app.models.menu_item import MenuItem
from app.models.platform import Invoice, Plan, PlatformSetting, Subscription, SubscriptionCoupon
from app.models.user import User
from app.utils.error_handlers import APIError, BadRequestError, ConflictError, NotFoundError
from app.utils.helpers import quantize_money


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_default_gst_percent() -> Decimal:
    setting = PlatformSetting.query.filter_by(setting_key="default_gst_percent").first()
    if setting and isinstance(setting.setting_value, dict):
        val = setting.setting_value.get("value")
        if val is not None:
            return Decimal(str(val))
    return Decimal("18.00")


def get_default_grace_days() -> int:
    setting = PlatformSetting.query.filter_by(setting_key="grace_period_days").first()
    if setting and isinstance(setting.setting_value, dict):
        val = setting.setting_value.get("days")
        if val is not None:
            return max(0, int(val))
    return 7


def evaluate_subscription_state(sub: Subscription | None) -> Subscription | None:
    """Auto-advance expired trials/grace periods into read-only expired status."""
    if sub is None:
        return None
    now = utcnow()
    changed = False

    if sub.status == "trial":
        trial_end = _aware(sub.trial_ends_at)
        if trial_end and now > trial_end:
            sub.status = "expired"
            changed = True
    elif sub.status == "active":
        period_end = _aware(sub.current_period_end)
        if period_end and now > period_end:
            grace_end = _aware(sub.grace_until)
            if grace_end and now <= grace_end:
                sub.status = "past_due"
            else:
                sub.status = "expired"
            changed = True
    elif sub.status == "past_due":
        grace_end = _aware(sub.grace_until)
        if grace_end and now > grace_end:
            sub.status = "expired"
            changed = True

    if changed:
        db.session.commit()
    return sub


def get_latest_cafe_subscription(cafe_id: int) -> Subscription | None:
    sub = (
        Subscription.query.filter_by(cafe_id=cafe_id)
        .order_by(Subscription.subscription_id.desc())
        .first()
    )
    return evaluate_subscription_state(sub)


def is_subscription_read_only(sub: Subscription | None) -> bool:
    if sub is None:
        return False
    if sub.status in ("expired", "cancelled"):
        return True
    if sub.status == "past_due":
        grace_end = _aware(sub.grace_until)
        if grace_end is None or utcnow() > grace_end:
            return True
    return False


def check_cafe_write_allowed(cafe_id: int) -> Subscription | None:
    """Block mutations when a cafe's subscription is expired/cancelled/past-grace."""
    sub = get_latest_cafe_subscription(cafe_id)
    if is_subscription_read_only(sub):
        raise APIError(
            "Subscription expired or cancelled — cafe is in read-only mode. Please renew your plan.",
            status_code=402,
            details={"code": "SUBSCRIPTION_READ_ONLY", "subscription_status": sub.status},
        )
    return sub


def check_stall_user_limit(
    cafe_id: int,
    *,
    target_role: str | None = None,
    exclude_user_id: int | None = None,
) -> None:
    """Enforce food court stall user limits (default 3: 1 owner + up to 2 staff, configurable via Plan.limits)."""
    sub = check_cafe_write_allowed(cafe_id)
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        return

    is_stall = cafe.outlet_type == "stall" or cafe.food_court_id is not None
    if not is_stall:
        return

    limits = (sub.plan.limits or {}) if (sub and sub.plan) else {}
    max_stall_users = int(limits.get("max_stall_users", 3))
    max_stall_owners = int(limits.get("max_stall_owners", 1))
    max_stall_staff = max(0, max_stall_users - max_stall_owners)

    base_q = User.query.filter(User.cafe_id == cafe_id)
    if exclude_user_id is not None:
        base_q = base_q.filter(User.user_id != exclude_user_id)

    users = base_q.all()
    if exclude_user_id is None and len(users) >= max_stall_users:
        raise APIError(
            f"Stall user limit reached: stalls allow up to {max_stall_users} users ({max_stall_owners} owner + up to {max_stall_staff} staff).",
            status_code=402 if "max_stall_users" in limits else 400,
            details={
                "code": "STALL_USER_LIMIT_EXCEEDED",
                "resource": "stall_users",
                "limit": max_stall_users,
                "current": len(users),
            },
        )

    if target_role == "owner":
        owner_count = sum(1 for u in users if u.role == "owner")
        if owner_count >= max_stall_owners:
            raise APIError(
                f"Stall owner limit reached: a stall can have at most {max_stall_owners} owner account(s).",
                status_code=400,
                details={
                    "code": "STALL_OWNER_LIMIT_EXCEEDED",
                    "resource": "stall_owners",
                    "limit": max_stall_owners,
                    "current": owner_count,
                },
            )
    elif target_role in ("manager", "staff"):
        staff_count = sum(1 for u in users if u.role in ("manager", "staff"))
        if staff_count >= max_stall_staff:
            raise APIError(
                f"Stall staff limit reached: a stall can have at most {max_stall_staff} staff account(s) alongside the owner.",
                status_code=400,
                details={
                    "code": "STALL_STAFF_LIMIT_EXCEEDED",
                    "resource": "stall_staff",
                    "limit": max_stall_staff,
                    "current": staff_count,
                },
            )


def check_cafe_plan_limit(
    cafe_id: int,
    resource_type: str,
    *,
    target_role: str | None = None,
    exclude_user_id: int | None = None,
) -> None:
    """Enforce plan limits (`max_items`, `max_staff`, `max_stall_users`) and feature flags on creation."""
    sub = check_cafe_write_allowed(cafe_id)
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()

    if resource_type == "staff" and cafe is not None and cafe.is_stall:
        check_stall_user_limit(
            cafe_id,
            target_role=target_role,
            exclude_user_id=exclude_user_id,
        )
        return

    if sub is None or sub.plan is None:
        return

    plan = sub.plan
    limits = plan.limits or {}
    effective_flags = dict(plan.feature_flags or {})
    if cafe and isinstance(cafe.feature_overrides, dict):
        effective_flags.update(cafe.feature_overrides)

    if resource_type == "menu_items":
        max_items = limits.get("max_items")
        if max_items is not None:
            current_count = MenuItem.query.filter_by(
                cafe_id=cafe_id, is_deleted=False
            ).count()
            if current_count >= int(max_items):
                raise APIError(
                    f"Plan limit reached: '{plan.name}' allows up to {max_items} menu items. Please upgrade your subscription.",
                    status_code=402,
                    details={
                        "code": "PLAN_LIMIT_EXCEEDED",
                        "resource": "menu_items",
                        "limit": int(max_items),
                        "current": current_count,
                    },
                )
    elif resource_type == "staff":
        max_staff = limits.get("max_staff")
        if max_staff is not None:
            current_count = User.query.filter_by(cafe_id=cafe_id).count()
            if current_count >= int(max_staff):
                raise APIError(
                    f"Plan limit reached: '{plan.name}' allows up to {max_staff} staff accounts. Please upgrade your subscription.",
                    status_code=402,
                    details={
                        "code": "PLAN_LIMIT_EXCEEDED",
                        "resource": "staff",
                        "limit": int(max_staff),
                        "current": current_count,
                    },
                )
    elif resource_type == "discounts":
        if effective_flags.get("discounts") is False:
            raise APIError(
                f"Discounts feature is disabled on the '{plan.name}' plan.",
                status_code=403,
                details={"code": "FEATURE_DISABLED", "feature": "discounts"},
            )


def _resolve_coupon(coupon_code: str | None) -> SubscriptionCoupon | None:
    if not coupon_code:
        return None
    normalized = coupon_code.strip().upper()
    coupon = SubscriptionCoupon.query.filter_by(code=normalized).first()
    if coupon is None or not coupon.is_active:
        raise BadRequestError(f"Subscription coupon '{normalized}' is invalid or inactive")
    now = utcnow()
    if coupon.valid_from and now < _aware(coupon.valid_from):
        raise BadRequestError(f"Subscription coupon '{normalized}' is not active yet")
    if coupon.valid_to and now > _aware(coupon.valid_to):
        raise BadRequestError(f"Subscription coupon '{normalized}' has expired")
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise ConflictError(f"Subscription coupon '{normalized}' usage limit reached")
    return coupon


def create_gst_invoice(
    *,
    cafe: Cafe,
    subscription: Subscription | None,
    plan: Plan | None,
    base_amount: Decimal,
    coupon: SubscriptionCoupon | None = None,
    status: str = "paid",
    gst_percent: Decimal | None = None,
    billing_gstin: str | None = None,
    notes: str | None = None,
) -> Invoice:
    subtotal = quantize_money(base_amount)
    discount_amount = Decimal("0.00")
    if coupon is not None:
        if coupon.type == "percent":
            discount_amount = quantize_money(subtotal * Decimal(str(coupon.value)) / Decimal("100"))
        else:
            discount_amount = quantize_money(coupon.value)
        discount_amount = min(discount_amount, subtotal)
        coupon.used_count += 1

    taxable = quantize_money(max(Decimal("0.00"), subtotal - discount_amount))
    gst_pct = quantize_money(gst_percent if gst_percent is not None else get_default_gst_percent())
    gst_amount = quantize_money(taxable * gst_pct / Decimal("100"))
    cgst = quantize_money(gst_amount / Decimal("2"))
    sgst = quantize_money(gst_amount - cgst)
    total_amount = quantize_money(taxable + gst_amount)

    now = utcnow()
    inv_number = f"INV-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    invoice = Invoice(
        invoice_number=inv_number,
        cafe_id=cafe.cafe_id,
        subscription_id=subscription.subscription_id if subscription else None,
        plan_id=plan.plan_id if plan else None,
        subtotal=subtotal,
        discount_amount=discount_amount,
        gst_percent=gst_pct,
        gst_amount=gst_amount,
        cgst_amount=cgst,
        sgst_amount=sgst,
        total_amount=total_amount,
        currency=cafe.currency or "INR",
        status=status,
        coupon_code=coupon.code if coupon else None,
        billing_gstin=billing_gstin,
        paid_at=now if status == "paid" else None,
        due_date=now + timedelta(days=7) if status == "pending" else now,
        notes=notes,
    )
    db.session.add(invoice)
    return invoice


def assign_subscription(
    *,
    cafe: Cafe,
    plan: Plan,
    billing_cycle: str = "monthly",
    start_as_trial: bool = False,
    coupon_code: str | None = None,
    commission_percent: Decimal | None = None,
    generate_invoice_flag: bool = True,
    billing_gstin: str | None = None,
) -> tuple[Subscription, Invoice | None]:
    now = utcnow()
    coupon = _resolve_coupon(coupon_code)

    # Cancel any prior non-terminal subscription for clarity
    prior_subs = Subscription.query.filter(
        Subscription.cafe_id == cafe.cafe_id,
        Subscription.status.in_(("trial", "active", "past_due")),
    ).all()
    for p in prior_subs:
        p.status = "cancelled"
        p.cancelled_at = now

    period_days = 365 if billing_cycle == "yearly" else 30
    trial_days = int(plan.trial_days or 0)
    status = "trial" if (start_as_trial and trial_days > 0) else "active"
    trial_ends_at = (now + timedelta(days=trial_days)) if status == "trial" else None
    period_end = trial_ends_at if status == "trial" else (now + timedelta(days=period_days))

    discount_pct = Decimal("0.00")
    if coupon and coupon.type == "percent":
        discount_pct = quantize_money(coupon.value)

    sub = Subscription(
        cafe_id=cafe.cafe_id,
        plan_id=plan.plan_id,
        billing_cycle=billing_cycle,
        status=status,
        trial_ends_at=trial_ends_at,
        current_period_start=now,
        current_period_end=period_end,
        commission_percent=commission_percent
        if commission_percent is not None
        else plan.commission_percent,
        coupon_code=coupon.code if coupon else None,
        discount_percent=discount_pct,
        failed_payment_count=0,
    )
    db.session.add(sub)
    db.session.flush()

    invoice = None
    if generate_invoice_flag and status == "active":
        base_price = (
            Decimal(str(plan.price_yearly))
            if billing_cycle == "yearly"
            else Decimal(str(plan.price_monthly))
        )
        invoice = create_gst_invoice(
            cafe=cafe,
            subscription=sub,
            plan=plan,
            base_amount=base_price,
            coupon=coupon,
            status="paid",
            billing_gstin=billing_gstin,
            notes=f"{plan.name} ({billing_cycle}) subscription",
        )

    db.session.commit()
    return sub, invoice


def change_subscription_plan(
    sub: Subscription,
    *,
    new_plan: Plan,
    billing_cycle: str | None = None,
    coupon_code: str | None = None,
    commission_percent: Decimal | None = None,
    generate_invoice_flag: bool = True,
) -> tuple[Subscription, Invoice | None]:
    now = utcnow()
    coupon = _resolve_coupon(coupon_code)
    cycle = billing_cycle or sub.billing_cycle or "monthly"
    period_days = 365 if cycle == "yearly" else 30

    sub.plan_id = new_plan.plan_id
    sub.billing_cycle = cycle
    sub.status = "active"
    sub.current_period_start = now
    sub.current_period_end = now + timedelta(days=period_days)
    sub.grace_until = None
    sub.commission_percent = (
        commission_percent
        if commission_percent is not None
        else new_plan.commission_percent
    )
    if coupon:
        sub.coupon_code = coupon.code
        if coupon.type == "percent":
            sub.discount_percent = quantize_money(coupon.value)

    invoice = None
    if generate_invoice_flag:
        base_price = (
            Decimal(str(new_plan.price_yearly))
            if cycle == "yearly"
            else Decimal(str(new_plan.price_monthly))
        )
        invoice = create_gst_invoice(
            cafe=sub.cafe,
            subscription=sub,
            plan=new_plan,
            base_amount=base_price,
            coupon=coupon,
            status="paid",
            notes=f"Plan changed to {new_plan.name} ({cycle})",
        )

    db.session.commit()
    return sub, invoice


def extend_subscription(sub: Subscription, *, days: int) -> Subscription:
    now = utcnow()
    delta = timedelta(days=days)
    if sub.status == "trial":
        base = max(_aware(sub.trial_ends_at) or now, now)
        sub.trial_ends_at = base + delta
        sub.current_period_end = sub.trial_ends_at
    else:
        base = max(_aware(sub.current_period_end) or now, now)
        sub.current_period_end = base + delta
        if sub.status in ("expired", "past_due"):
            sub.status = "active"
            sub.grace_until = None
    db.session.commit()
    return sub


def mark_subscription_past_due(
    sub: Subscription, *, grace_days: int | None = None, create_failed_invoice: bool = True
) -> tuple[Subscription, Invoice | None]:
    now = utcnow()
    days = grace_days if grace_days is not None else get_default_grace_days()
    sub.status = "past_due"
    sub.grace_until = now + timedelta(days=days)
    sub.failed_payment_count = (sub.failed_payment_count or 0) + 1

    invoice = None
    if create_failed_invoice and sub.plan:
        base_price = (
            Decimal(str(sub.plan.price_yearly))
            if sub.billing_cycle == "yearly"
            else Decimal(str(sub.plan.price_monthly))
        )
        invoice = create_gst_invoice(
            cafe=sub.cafe,
            subscription=sub,
            plan=sub.plan,
            base_amount=base_price,
            status="failed",
            notes=f"Payment failed — grace period until {sub.grace_until.date().isoformat()}",
        )

    db.session.commit()
    return sub, invoice

