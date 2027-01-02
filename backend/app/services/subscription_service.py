import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import or_

from app.extensions import db
from app.models.cafe import Cafe
from app.models.menu_item import MenuItem
from app.models.order import Order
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


def evaluate_subscription_state(
    sub: Subscription | None, *, now: datetime | None = None, commit: bool = True
) -> Subscription | None:
    """Auto-advance expired trials into expired and expired active periods into past_due grace -> expired."""
    if sub is None:
        return None
    current_now = _aware(now) or utcnow()
    changed = False

    if sub.status == "trial":
        trial_end = _aware(sub.trial_ends_at)
        if trial_end and current_now > trial_end:
            sub.status = "expired"
            changed = True
    elif sub.status == "active":
        period_end = _aware(sub.current_period_end)
        if period_end and current_now > period_end:
            grace_end = _aware(sub.grace_until)
            if grace_end is None:
                grace_days = get_default_grace_days()
                if grace_days > 0:
                    grace_end = period_end + timedelta(days=grace_days)
                    sub.grace_until = grace_end
            if grace_end and current_now <= grace_end:
                sub.status = "past_due"
            else:
                sub.status = "expired"
            changed = True
    elif sub.status == "past_due":
        grace_end = _aware(sub.grace_until)
        if grace_end and current_now > grace_end:
            sub.status = "expired"
            changed = True

    if changed and commit:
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


def _plan_price(plan: Plan, billing_cycle: str) -> Decimal:
    return quantize_money(
        Decimal(str(plan.price_yearly))
        if billing_cycle == "yearly"
        else Decimal(str(plan.price_monthly))
    )


def create_gst_invoice(
    *,
    cafe: Cafe,
    subscription: Subscription | None,
    plan: Plan | None,
    base_amount: Decimal,
    coupon: SubscriptionCoupon | None = None,
    status: str = "pending",
    gst_percent: Decimal | None = None,
    billing_gstin: str | None = None,
    notes: str | None = None,
    invoice_type: str = "manual",
    billing_cycle: str | None = None,
    plan_amount: Decimal | None = None,
    proration_credit: Decimal = Decimal("0.00"),
    commission_percent: Decimal = Decimal("0.00"),
    commission_order_gmv: Decimal = Decimal("0.00"),
    commission_orders_count: int = 0,
    commission_amount: Decimal = Decimal("0.00"),
    commission_adjustment_amount: Decimal = Decimal("0.00"),
    due_date: datetime | None = None,
) -> Invoice:
    resolved_plan_amt = quantize_money(plan_amount if plan_amount is not None else base_amount)
    resolved_proration = quantize_money(
        min(resolved_plan_amt, max(Decimal("0.00"), proration_credit))
    )
    net_plan_amt = quantize_money(max(Decimal("0.00"), resolved_plan_amt - resolved_proration))
    resolved_comm_amt = quantize_money(max(Decimal("0.00"), commission_amount))
    resolved_comm_adj = quantize_money(max(Decimal("0.00"), commission_adjustment_amount))

    discount_amount = Decimal("0.00")
    if coupon is not None:
        if coupon.type == "percent":
            discount_amount = quantize_money(
                net_plan_amt * Decimal(str(coupon.value)) / Decimal("100")
            )
        else:
            discount_amount = quantize_money(coupon.value)
        discount_amount = min(discount_amount, net_plan_amt)
        coupon.used_count += 1

    subtotal = quantize_money(
        max(Decimal("0.00"), net_plan_amt + resolved_comm_amt - resolved_comm_adj)
    )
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
        invoice_type=invoice_type,
        billing_cycle=billing_cycle,
        plan_amount=resolved_plan_amt,
        proration_credit=resolved_proration,
        commission_percent=quantize_money(commission_percent),
        commission_order_gmv=quantize_money(commission_order_gmv),
        commission_orders_count=int(commission_orders_count or 0),
        commission_amount=resolved_comm_amt,
        commission_adjustment_amount=resolved_comm_adj,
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
        due_date=due_date or (now + timedelta(days=7) if status == "pending" else now),
        notes=notes,
    )
    db.session.add(invoice)
    return invoice


def release_invoice_commission_orders(invoice_id: int) -> None:
    """Clear commission tracking links if a pending/unpaid invoice is voided."""
    Order.query.filter_by(commission_invoice_id=invoice_id).update(
        {"commission_invoice_id": None}, synchronize_session=False
    )
    Order.query.filter_by(commission_adjusted_invoice_id=invoice_id).update(
        {"commission_adjusted_invoice_id": None}, synchronize_session=False
    )


def compute_commission_for_subscription(sub: Subscription) -> dict:
    """Compute commission for unbilled paid online orders (excluding cancelled/refunded) + post-invoice refund credits."""
    comm_pct = quantize_money(
        Decimal(
            str(
                sub.commission_percent
                if sub.commission_percent is not None
                else (sub.plan.commission_percent if sub.plan else 0)
            )
        )
    )

    unbilled_orders: list[Order] = []
    comm_gmv = Decimal("0.00")
    gross_comm = Decimal("0.00")

    if comm_pct > Decimal("0.00"):
        unbilled_orders = (
            Order.query.filter(
                Order.cafe_id == sub.cafe_id,
                Order.payment_status == "paid",
                Order.payment_mode == "online",
                Order.status != "cancelled",
                Order.refunded_at.is_(None),
                Order.commission_invoice_id.is_(None),
            )
            .order_by(Order.order_id.asc())
            .all()
        )
        comm_gmv = quantize_money(
            sum((Decimal(str(o.total or 0)) for o in unbilled_orders), Decimal("0.00"))
        )
        gross_comm = quantize_money(comm_gmv * comm_pct / Decimal("100"))

    adjusted_orders = (
        Order.query.join(Invoice, Order.commission_invoice_id == Invoice.invoice_id)
        .filter(
            Order.cafe_id == sub.cafe_id,
            Invoice.status != "void",
            or_(Order.status == "cancelled", Order.payment_status == "refunded"),
            Order.commission_adjusted_invoice_id.is_(None),
        )
        .order_by(Order.order_id.asc())
        .all()
    )
    clawback = Decimal("0.00")
    for ord_row in adjusted_orders:
        orig_inv = Invoice.query.filter_by(invoice_id=ord_row.commission_invoice_id).first()
        orig_pct = (
            Decimal(str(orig_inv.commission_percent))
            if orig_inv and orig_inv.commission_percent is not None
            else comm_pct
        )
        clawback += quantize_money(Decimal(str(ord_row.total or 0)) * orig_pct / Decimal("100"))

    return {
        "commission_percent": comm_pct,
        "unbilled_orders": unbilled_orders,
        "commission_order_gmv": comm_gmv,
        "commission_orders_count": len(unbilled_orders),
        "commission_amount": gross_comm,
        "adjusted_orders": adjusted_orders,
        "commission_adjustment_amount": quantize_money(clawback),
    }


def mark_invoice_paid(
    invoice: Invoice,
    *,
    razorpay_payment_id: str | None = None,
    notes: str | None = None,
    commit: bool = True,
) -> tuple[Invoice, Subscription | None]:
    """Idempotently mark an invoice paid and activate/extend/switch its subscription."""
    if invoice.status == "void":
        raise ConflictError("Cannot mark a void invoice as paid")

    now = utcnow()
    if invoice.status != "paid":
        invoice.status = "paid"
        invoice.paid_at = invoice.paid_at or now
    elif invoice.paid_at is None:
        invoice.paid_at = now

    if razorpay_payment_id and not invoice.razorpay_payment_id:
        invoice.razorpay_payment_id = razorpay_payment_id
    if notes is not None:
        invoice.notes = notes

    sub = invoice.subscription
    if sub is not None and invoice.period_applied_at is None:
        cycle = invoice.billing_cycle or sub.billing_cycle or "monthly"
        period_days = 365 if cycle == "yearly" else 30

        target_plan_id = invoice.plan_id or sub.pending_plan_id or sub.plan_id
        target_plan = Plan.query.filter_by(plan_id=target_plan_id).first()

        if invoice.invoice_type in ("initial", "plan_change"):
            # Initial activation or immediate prorated plan change starts a fresh cycle from payment
            sub.status = "active"
            sub.grace_until = None
            sub.trial_ends_at = None
            sub.billing_cycle = cycle
            sub.current_period_start = now
            sub.current_period_end = now + timedelta(days=period_days)
            if target_plan is not None:
                sub.plan_id = target_plan.plan_id
                if invoice.invoice_type == "plan_change":
                    sub.commission_percent = target_plan.commission_percent
            sub.pending_plan_id = None
            sub.pending_billing_cycle = None
        else:
            # Renewal (or manual invoice): preserve any remaining trial or current period days
            trial_end = _aware(sub.trial_ends_at)
            period_end = _aware(sub.current_period_end)
            candidates = [now]
            if trial_end is not None:
                candidates.append(trial_end)
            if period_end is not None:
                candidates.append(period_end)
            base = max(candidates)

            sub.current_period_start = sub.current_period_start or now
            sub.current_period_end = base + timedelta(days=period_days)
            sub.trial_ends_at = None
            sub.grace_until = None
            sub.status = "active"

            if sub.pending_plan_id or (invoice.plan_id and invoice.plan_id != sub.plan_id):
                next_plan_id = invoice.plan_id or sub.pending_plan_id
                next_plan = Plan.query.filter_by(plan_id=next_plan_id).first()
                if next_plan is not None:
                    sub.plan_id = next_plan.plan_id
                    sub.billing_cycle = invoice.billing_cycle or sub.pending_billing_cycle or cycle
                    sub.commission_percent = next_plan.commission_percent
                sub.pending_plan_id = None
                sub.pending_billing_cycle = None
            else:
                sub.billing_cycle = cycle

        invoice.period_applied_at = now

    if commit:
        db.session.commit()
    return invoice, sub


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

    prior_subs = Subscription.query.filter(
        Subscription.cafe_id == cafe.cafe_id,
        Subscription.status.in_(("trial", "active", "past_due")),
    ).all()
    for p in prior_subs:
        p.status = "cancelled"
        p.cancelled_at = now

    period_days = 365 if billing_cycle == "yearly" else 30
    trial_days = int(plan.trial_days or 0)
    is_trial = bool(start_as_trial and trial_days > 0)

    discount_pct = Decimal("0.00")
    if coupon and coupon.type == "percent":
        discount_pct = quantize_money(coupon.value)

    if is_trial:
        trial_ends_at = now + timedelta(days=trial_days)
        sub_status = "trial"
        period_start = now
        period_end = trial_ends_at
    elif not generate_invoice_flag:
        trial_ends_at = None
        sub_status = "active"
        period_start = now
        period_end = now + timedelta(days=period_days)
    else:
        # Pending payment: remain read-only until invoice payment is verified
        trial_ends_at = None
        sub_status = "past_due"
        period_start = None
        period_end = None

    sub = Subscription(
        cafe_id=cafe.cafe_id,
        plan_id=plan.plan_id,
        billing_cycle=billing_cycle,
        status=sub_status,
        trial_ends_at=trial_ends_at,
        current_period_start=period_start,
        current_period_end=period_end,
        grace_until=None,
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
    if generate_invoice_flag and not is_trial:
        base_price = _plan_price(plan, billing_cycle)
        invoice = create_gst_invoice(
            cafe=cafe,
            subscription=sub,
            plan=plan,
            base_amount=base_price,
            plan_amount=base_price,
            coupon=coupon,
            status="pending",
            billing_gstin=billing_gstin,
            invoice_type="initial",
            billing_cycle=billing_cycle,
            notes=f"{plan.name} ({billing_cycle}) subscription",
        )
        db.session.flush()
        if invoice.total_amount <= Decimal("0.00"):
            mark_invoice_paid(invoice, commit=False)

    db.session.commit()
    return sub, invoice


def _compute_unused_plan_credit(sub: Subscription, now: datetime) -> Decimal:
    """Compute remaining rupee credit on an active paid cycle (trial credit is always 0)."""
    if sub.status != "active" or sub.plan is None:
        return Decimal("0.00")
    period_end = _aware(sub.current_period_end)
    if period_end is None or period_end <= now:
        return Decimal("0.00")

    old_days = 365 if sub.billing_cycle == "yearly" else 30
    period_start = _aware(sub.current_period_start) or (period_end - timedelta(days=old_days))
    total_seconds = max(Decimal("1"), Decimal(str((period_end - period_start).total_seconds())))
    remaining_seconds = min(
        total_seconds,
        max(Decimal("0"), Decimal(str((period_end - now).total_seconds()))),
    )

    old_base = _plan_price(sub.plan, sub.billing_cycle or "monthly")
    old_disc_pct = Decimal(str(sub.discount_percent or 0))
    old_effective = quantize_money(old_base * (Decimal("100") - old_disc_pct) / Decimal("100"))
    return quantize_money(old_effective * remaining_seconds / total_seconds)


def change_subscription_plan(
    sub: Subscription,
    *,
    new_plan: Plan,
    billing_cycle: str | None = None,
    coupon_code: str | None = None,
    commission_percent: Decimal | None = None,
    generate_invoice_flag: bool = True,
    effective: str = "auto",
) -> tuple[Subscription, Invoice | None]:
    now = utcnow()
    coupon = _resolve_coupon(coupon_code)
    cycle = billing_cycle or sub.billing_cycle or "monthly"
    period_days = 365 if cycle == "yearly" else 30
    new_base_price = _plan_price(new_plan, cycle)

    if not generate_invoice_flag:
        sub.plan_id = new_plan.plan_id
        sub.billing_cycle = cycle
        sub.status = "active"
        sub.trial_ends_at = None
        sub.current_period_start = now
        sub.current_period_end = now + timedelta(days=period_days)
        sub.grace_until = None
        sub.pending_plan_id = None
        sub.pending_billing_cycle = None
        sub.commission_percent = (
            commission_percent
            if commission_percent is not None
            else new_plan.commission_percent
        )
        if coupon:
            sub.coupon_code = coupon.code
            if coupon.type == "percent":
                sub.discount_percent = quantize_money(coupon.value)
        db.session.commit()
        return sub, None

    unused_credit = _compute_unused_plan_credit(sub, now)
    old_base_price = _plan_price(sub.plan, sub.billing_cycle or "monthly") if sub.plan else Decimal("0.00")
    has_future_period = bool(
        (sub.status == "active" and _aware(sub.current_period_end) and _aware(sub.current_period_end) > now)
        or (sub.status == "trial" and _aware(sub.trial_ends_at) and _aware(sub.trial_ends_at) > now)
    )
    is_downgrade = bool(sub.status == "active" and has_future_period and (new_base_price < old_base_price or new_base_price <= unused_credit))
    apply_next_cycle = effective == "next_cycle" or (effective == "auto" and is_downgrade)

    if apply_next_cycle and has_future_period:
        sub.pending_plan_id = new_plan.plan_id
        sub.pending_billing_cycle = cycle
        target_due = _aware(sub.trial_ends_at) if sub.status == "trial" else _aware(sub.current_period_end)
        invoice = create_gst_invoice(
            cafe=sub.cafe,
            subscription=sub,
            plan=new_plan,
            base_amount=new_base_price,
            plan_amount=new_base_price,
            coupon=coupon,
            status="pending",
            invoice_type="renewal",
            billing_cycle=cycle,
            due_date=target_due,
            notes=f"Scheduled plan change to {new_plan.name} ({cycle}) starting next cycle",
        )
        db.session.flush()
        if invoice.total_amount <= Decimal("0.00"):
            mark_invoice_paid(invoice, commit=False)
        db.session.commit()
        return sub, invoice

    # Immediate upgrade / switch: prorate unused balance on active paid plan (trial gives 0 credit)
    # Void any stale unpaid plan_change invoices on this subscription
    stale_changes = Invoice.query.filter(
        Invoice.subscription_id == sub.subscription_id,
        Invoice.invoice_type == "plan_change",
        Invoice.status.in_(("pending", "failed")),
    ).all()
    for stale in stale_changes:
        stale.status = "void"

    proration = min(new_base_price, unused_credit) if sub.status == "active" else Decimal("0.00")
    invoice = create_gst_invoice(
        cafe=sub.cafe,
        subscription=sub,
        plan=new_plan,
        base_amount=new_base_price,
        plan_amount=new_base_price,
        proration_credit=proration,
        coupon=coupon,
        status="pending",
        invoice_type="plan_change",
        billing_cycle=cycle,
        notes=f"Plan change to {new_plan.name} ({cycle})"
        + (f" (proration credit {proration:.2f})" if proration > 0 else ""),
    )
    db.session.flush()
    if invoice.total_amount <= Decimal("0.00"):
        mark_invoice_paid(invoice, commit=False)
    db.session.commit()
    return sub, invoice


def generate_renewal_invoice_for_subscription(
    sub: Subscription,
    *,
    plan_override: Plan | None = None,
    cycle_override: str | None = None,
    coupon_code: str | None = None,
    billing_gstin: str | None = None,
    now: datetime | None = None,
) -> Invoice:
    """Create (or return existing pending) renewal invoice including period commission & refund adjustments."""
    current_now = _aware(now) or utcnow()
    if plan_override is None and cycle_override is None and coupon_code is None:
        existing_pending = (
            Invoice.query.filter(
                Invoice.subscription_id == sub.subscription_id,
                Invoice.invoice_type == "renewal",
                Invoice.status.in_(("pending", "failed")),
            )
            .order_by(Invoice.invoice_id.desc())
            .first()
        )
        if existing_pending is not None:
            if existing_pending.status == "failed":
                existing_pending.status = "pending"
                db.session.commit()
            return existing_pending
    else:
        stale_renewals = Invoice.query.filter(
            Invoice.subscription_id == sub.subscription_id,
            Invoice.invoice_type == "renewal",
            Invoice.status.in_(("pending", "failed")),
        ).all()
        for stale in stale_renewals:
            stale.status = "void"
            release_invoice_commission_orders(stale.invoice_id)

    target_plan = plan_override or sub.pending_plan or sub.plan
    if target_plan is None:
        raise BadRequestError("Subscription has no plan associated")
    target_cycle = cycle_override or sub.pending_billing_cycle or sub.billing_cycle or "monthly"
    coupon = _resolve_coupon(coupon_code)
    base_price = _plan_price(target_plan, target_cycle)

    comm_data = compute_commission_for_subscription(sub)
    due_base = _aware(sub.trial_ends_at) if sub.status == "trial" else _aware(sub.current_period_end)
    due_dt = max(due_base or current_now, current_now)

    invoice = create_gst_invoice(
        cafe=sub.cafe,
        subscription=sub,
        plan=target_plan,
        base_amount=base_price,
        plan_amount=base_price,
        coupon=coupon,
        status="pending",
        billing_gstin=billing_gstin,
        invoice_type="renewal",
        billing_cycle=target_cycle,
        commission_percent=comm_data["commission_percent"],
        commission_order_gmv=comm_data["commission_order_gmv"],
        commission_orders_count=comm_data["commission_orders_count"],
        commission_amount=comm_data["commission_amount"],
        commission_adjustment_amount=comm_data["commission_adjustment_amount"],
        due_date=due_dt,
        notes=f"{target_plan.name} ({target_cycle}) renewal",
    )
    db.session.flush()

    for ord_row in comm_data["unbilled_orders"]:
        ord_row.commission_invoice_id = invoice.invoice_id
    for ord_row in comm_data["adjusted_orders"]:
        ord_row.commission_adjusted_invoice_id = invoice.invoice_id

    if invoice.total_amount <= Decimal("0.00"):
        mark_invoice_paid(invoice, commit=False)

    db.session.commit()
    return invoice


def run_daily_subscription_billing(
    *, now: datetime | None = None, dry_run: bool = False
) -> dict:
    """Evaluate grace periods/expiries and generate pending renewal invoices 7 days before expiry."""
    current_now = _aware(now) or utcnow()
    renewal_horizon = current_now + timedelta(days=7)

    all_subs = Subscription.query.order_by(Subscription.subscription_id.desc()).all()
    latest_by_cafe: dict[int, Subscription] = {}
    for sub in all_subs:
        if sub.cafe_id not in latest_by_cafe:
            latest_by_cafe[sub.cafe_id] = sub

    summary = {
        "evaluated": 0,
        "moved_to_past_due": 0,
        "expired": 0,
        "invoices_created": 0,
        "invoice_ids": [],
        "dry_run": dry_run,
    }

    for sub in latest_by_cafe.values():
        if sub.status not in ("trial", "active", "past_due"):
            continue
        summary["evaluated"] += 1
        prev_status = sub.status

        if dry_run:
            # Inspect without mutating database
            expiry_dt = _aware(sub.trial_ends_at) if sub.status == "trial" else _aware(sub.current_period_end)
            if expiry_dt is not None and expiry_dt <= renewal_horizon:
                existing_pending = Invoice.query.filter(
                    Invoice.subscription_id == sub.subscription_id,
                    Invoice.invoice_type == "renewal",
                    Invoice.status.in_(("pending", "failed")),
                ).first()
                if existing_pending is None and not (sub.status == "past_due" and sub.current_period_end is None):
                    summary["invoices_created"] += 1
            continue

        evaluate_subscription_state(sub, now=current_now, commit=False)
        if prev_status != sub.status:
            if sub.status == "past_due":
                summary["moved_to_past_due"] += 1
            elif sub.status == "expired":
                summary["expired"] += 1

        if sub.status not in ("trial", "active", "past_due"):
            continue

        # Skip unactivated initial subscriptions (no active period yet)
        if sub.status == "past_due" and sub.current_period_end is None:
            continue

        expiry_dt = _aware(sub.trial_ends_at) if sub.status == "trial" else _aware(sub.current_period_end)
        if expiry_dt is None or expiry_dt > renewal_horizon:
            continue

        existing_pending = (
            Invoice.query.filter(
                Invoice.subscription_id == sub.subscription_id,
                Invoice.invoice_type == "renewal",
                Invoice.status.in_(("pending", "failed")),
            )
            .order_by(Invoice.invoice_id.desc())
            .first()
        )
        if existing_pending is None:
            inv = generate_renewal_invoice_for_subscription(sub, now=current_now)
            summary["invoices_created"] += 1
            summary["invoice_ids"].append(inv.invoice_id)

    if not dry_run:
        db.session.commit()

    return summary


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
        base_price = _plan_price(sub.plan, sub.billing_cycle or "monthly")
        invoice = create_gst_invoice(
            cafe=sub.cafe,
            subscription=sub,
            plan=sub.plan,
            base_amount=base_price,
            plan_amount=base_price,
            status="failed",
            invoice_type="renewal",
            billing_cycle=sub.billing_cycle or "monthly",
            notes=f"Payment failed — grace period until {sub.grace_until.date().isoformat()}",
        )

    db.session.commit()
    return sub, invoice
