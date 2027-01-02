from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import secrets
import threading

from flask import current_app
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.cafe import Cafe
from app.models.discount import Discount
from app.models.food_court import FoodCourtOrder
from app.models.order import Order, OrderItem, OrderItemAddon
from app.models.platform import AuditLog
from app.services.notification_service import (
    cleanup_order_push_subscriptions,
    notify_order_ready,
)
from app.services.pricing_service import ComputedOrderQuote, calculate_order_quote
from app.utils.error_handlers import APIError, BadRequestError, ConflictError, NotFoundError
from app.utils.helpers import quantize_money

ALLOWED_STATUS_TRANSITIONS = {
    "pending": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"served", "cancelled"},
    "served": set(),
    "cancelled": set(),
}

MAX_PICKUP_VERIFY_ATTEMPTS = 5
PICKUP_VERIFY_LOCKOUT_SECONDS = 300

_TOKEN_LOCKS_GUARD = threading.Lock()
_TOKEN_LOCKS: dict[tuple[int, str], threading.Lock] = {}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _get_token_lock(cafe_id: int, token_date: date) -> threading.RLock:
    key = (cafe_id, token_date.isoformat())
    with _TOKEN_LOCKS_GUARD:
        lock = _TOKEN_LOCKS.get(key)
        if lock is None:
            lock = threading.RLock()
            _TOKEN_LOCKS[key] = lock
        return lock


def _generate_pickup_code() -> str:
    return f"{secrets.randbelow(10000):04d}"


def _next_token_number(cafe_id: int, token_date: date) -> int:
    max_no = (
        db.session.query(func.max(Order.token_no))
        .filter(Order.cafe_id == cafe_id, Order.token_date == token_date)
        .scalar()
    )
    return int(max_no or 0) + 1


def _acquire_db_cafe_lock(cafe_id: int) -> None:
    bind = db.session.get_bind()
    dialect_name = bind.dialect.name if bind is not None else ""
    if dialect_name == "postgresql":
        # Lock parent cafe row inside the active transaction to serialize daily token generation.
        db.session.execute(select(Cafe.cafe_id).where(Cafe.cafe_id == cafe_id).with_for_update())


def sort_orders_for_queue(orders: list[Order], prioritise_paid: bool) -> list[Order]:
    """Order active queue tickets cleanly (paid first when enabled, preserving FIFO within tiers)."""
    if prioritise_paid:
        return sorted(
            orders,
            key=lambda o: (
                0 if o.payment_status == "paid" else 1,
                _aware(o.created_at) or datetime.min.replace(tzinfo=timezone.utc),
                o.order_id,
            ),
        )
    return sorted(
        orders,
        key=lambda o: (
            _aware(o.created_at) or datetime.min.replace(tzinfo=timezone.utc),
            o.order_id,
        ),
    )


def get_cafe_order(cafe_id: int, order_id: int) -> Order:
    order = (
        Order.query.options(joinedload(Order.items).joinedload(OrderItem.addons))
        .filter_by(cafe_id=cafe_id, order_id=order_id)
        .first()
    )
    if order is None:
        raise NotFoundError("Order not found")
    return order


def sync_food_court_order_status(fc_order_id: int | None) -> None:
    """Recompute and persist parent FoodCourtOrder.status from its sub-orders."""
    if not fc_order_id:
        return
    fc_order = FoodCourtOrder.query.filter_by(fc_order_id=fc_order_id).first()
    if fc_order is None:
        return
    sub_orders = Order.query.filter_by(fc_order_id=fc_order_id).all()
    fc_order.status = FoodCourtOrder.derive_status_from_orders(sub_orders)


def sync_food_court_order_payment_status(fc_order_id: int | None) -> None:
    """Recompute and persist parent FoodCourtOrder.payment_status and totals from sub-orders."""
    if not fc_order_id:
        return
    fc_order = FoodCourtOrder.query.filter_by(fc_order_id=fc_order_id).first()
    if fc_order is None:
        return
    sub_orders = Order.query.filter_by(fc_order_id=fc_order_id).all()
    active = [o for o in sub_orders if o.status != "cancelled"]
    target_set = active or sub_orders
    if target_set:
        statuses = [o.payment_status for o in target_set]
        if all(s == "paid" for s in statuses):
            fc_order.payment_status = "paid"
        elif all(s == "failed" for s in statuses):
            fc_order.payment_status = "failed"
        else:
            fc_order.payment_status = "pending"

        modes = {o.payment_mode for o in target_set}
        if modes == {"online"}:
            fc_order.payment_method = "razorpay"
        elif modes == {"counter"}:
            fc_order.payment_method = "counter"
        else:
            fc_order.payment_method = "mixed"

    if active:
        fc_order.subtotal = quantize_money(
            sum((Decimal(str(o.subtotal)) for o in active), Decimal("0.00"))
        )
        fc_order.discount_amount = quantize_money(
            sum((Decimal(str(o.discount_amount)) for o in active), Decimal("0.00"))
        )
        fc_order.tax = quantize_money(
            sum((Decimal(str(o.tax)) for o in active), Decimal("0.00"))
        )
        fc_order.total = quantize_money(
            sum((Decimal(str(o.total)) for o in active), Decimal("0.00"))
        )
    fc_order.status = FoodCourtOrder.derive_status_from_orders(sub_orders)


def _resolve_payment_mode(payment_mode: str | None, payment_method: str | None) -> str:
    if payment_mode in ("online", "counter"):
        return payment_mode
    if payment_method and payment_method.strip().lower() == "razorpay":
        return "online"
    return "counter"


def build_order_from_quote(
    cafe: Cafe,
    quote: ComputedOrderQuote,
    *,
    table_no: str | None = None,
    customer_name: str | None = None,
    customer_phone: str | None = None,
    payment_method: str | None = None,
    payment_mode: str | None = None,
    fc_order_id: int | None = None,
) -> Order:
    """Create an Order + OrderItems + OrderItemAddons with concurrency-safe daily token & pickup code."""
    if quote.discount is not None:
        if quote.discount.usage_limit is not None:
            updated = (
                Discount.query.filter(
                    Discount.discount_id == quote.discount.discount_id,
                    Discount.used_count < Discount.usage_limit,
                )
                .update(
                    {"used_count": Discount.used_count + 1},
                    synchronize_session=False,
                )
            )
            if updated == 0:
                raise ConflictError(
                    f"Discount code '{quote.discount.code}' usage limit reached"
                )
        else:
            Discount.query.filter(
                Discount.discount_id == quote.discount.discount_id
            ).update(
                {"used_count": Discount.used_count + 1},
                synchronize_session=False,
            )

    today_utc = _utcnow().date()
    prefix = ((cafe.token_prefix or "A").strip().upper()) or "A"
    resolved_payment_mode = _resolve_payment_mode(payment_mode, payment_method)
    pickup_code = _generate_pickup_code()

    order = None
    in_proc_lock = _get_token_lock(cafe.cafe_id, today_utc)
    with in_proc_lock:
        _acquire_db_cafe_lock(cafe.cafe_id)
        for attempt in range(15):
            token_no = _next_token_number(cafe.cafe_id, today_utc) + (0 if attempt == 0 else attempt)
            # Re-check actual max on retry to skip any gap cleanly without colliding
            if attempt > 0:
                token_no = _next_token_number(cafe.cafe_id, today_utc)
            token_label = f"{prefix}-{token_no:03d}"
            candidate = Order(
                cafe_id=cafe.cafe_id,
                fc_order_id=fc_order_id,
                table_no=table_no,
                token_date=today_utc,
                token_no=token_no,
                token_label=token_label,
                pickup_code=pickup_code,
                payment_mode=resolved_payment_mode,
                customer_name=customer_name,
                customer_phone=customer_phone,
                status="pending",
                subtotal=quote.subtotal,
                discount_amount=quote.discount_amount,
                online_discount_amount=getattr(quote, "online_discount_amount", Decimal("0.00")),
                discount_code=quote.discount.code if quote.discount else None,
                tax=quote.tax,
                total=quote.total,
                payment_status="pending",
                payment_method=payment_method,
            )
            try:
                with db.session.begin_nested():
                    db.session.add(candidate)
                    db.session.flush()
                order = candidate
                break
            except IntegrityError:
                if attempt == 14:
                    raise

    assert order is not None

    for line in quote.lines:
        order_item = OrderItem(
            order_id=order.order_id,
            item_id=line.menu_item.item_id,
            variant_id=line.variant.variant_id if line.variant else None,
            item_name_snapshot=line.menu_item.name,
            variant_snapshot=line.variant.label if line.variant else None,
            unit_price_snapshot=line.unit_price,
            quantity=line.quantity,
            notes=line.notes,
        )
        db.session.add(order_item)
        db.session.flush()

        for addon in line.addons:
            db.session.add(
                OrderItemAddon(
                    order_item_id=order_item.order_item_id,
                    addon_id=addon.addon_id,
                    name_snapshot=addon.name,
                    price_snapshot=addon.price,
                )
            )

    return order


def place_order(cafe: Cafe, payload: dict) -> Order:
    """Validate pricing & stock server-side and persist an order with snapshots."""
    payment_mode = _resolve_payment_mode(
        payload.get("payment_mode"), payload.get("payment_method")
    )
    if payment_mode == "online" and not cafe.online_payment_available:
        raise BadRequestError(
            "Online payment is not enabled or verified for this cafe. Please choose Pay at Counter."
        )
    quote = calculate_order_quote(
        cafe=cafe,
        items_payload=payload["items"],
        discount_code=payload.get("discount_code"),
        payment_mode=payment_mode,
    )

    in_proc_lock = _get_token_lock(cafe.cafe_id, _utcnow().date())
    with in_proc_lock:
        order = build_order_from_quote(
            cafe=cafe,
            quote=quote,
            table_no=payload.get("table_no"),
            customer_name=payload.get("customer_name"),
            customer_phone=payload.get("customer_phone"),
            payment_method=payload.get("payment_method"),
            payment_mode=payment_mode,
        )
        db.session.commit()

    return get_cafe_order(cafe.cafe_id, order.order_id)


def transition_order_status(order: Order, new_status: str) -> Order:
    """Enforce pending -> preparing -> ready -> served and valid cancellations."""
    if new_status == order.status:
        return order

    allowed = ALLOWED_STATUS_TRANSITIONS.get(order.status, set())
    if new_status not in allowed:
        raise ConflictError(
            f"Cannot transition order from '{order.status}' to '{new_status}'"
        )

    if (
        new_status in ("preparing", "ready", "served")
        and order.payment_mode == "online"
        and order.payment_status != "paid"
    ):
        raise ConflictError(
            "Unpaid online orders cannot be sent to the kitchen until paid or switched to Pay at Counter"
        )

    now = _utcnow()
    order.status = new_status
    if new_status == "ready" and order.ready_at is None:
        order.ready_at = now
    elif new_status == "served" and order.handed_over_at is None:
        order.handed_over_at = now

    sync_food_court_order_status(order.fc_order_id)
    if new_status in ("served", "cancelled"):
        cleanup_order_push_subscriptions(order.order_id)
    db.session.commit()
    if new_status == "ready":
        notify_order_ready(order)
    return order


def switch_order_to_counter(order: Order) -> Order:
    """Convert an unpaid pending online order to Pay at Counter, removing any online discount."""
    if order.status != "pending":
        raise ConflictError(
            f"Cannot switch payment mode while order status is '{order.status}'"
        )
    if order.payment_status == "paid":
        raise ConflictError("Order is already paid")
    if order.payment_status == "refunded":
        raise ConflictError("Cannot switch a refunded order to Pay at Counter")

    cafe = order.cafe or Cafe.query.filter_by(cafe_id=order.cafe_id).first()
    tax_percent = quantize_money(cafe.tax_percent or 0) if cafe else Decimal("0.00")
    base_after_promo = quantize_money(
        max(
            Decimal("0.00"),
            Decimal(str(order.subtotal or 0)) - Decimal(str(order.discount_amount or 0)),
        )
    )
    counter_tax = quantize_money(base_after_promo * tax_percent / Decimal("100"))
    counter_total = quantize_money(base_after_promo + counter_tax)

    order.online_discount_amount = Decimal("0.00")
    order.tax = counter_tax
    order.total = counter_total
    order.payment_mode = "counter"
    order.payment_method = "counter"
    order.payment_status = "pending"
    order.razorpay_order_id = None

    if order.fc_order_id:
        sync_food_court_order_payment_status(order.fc_order_id)

    db.session.commit()
    return get_cafe_order(order.cafe_id, order.order_id)


def cancel_order(order: Order, customer_only: bool = False) -> Order:
    """Cancel an order according to staff or customer cancellation rules."""
    if customer_only:
        if order.status != "pending":
            raise ConflictError(
                "Customers can only cancel orders while status is 'pending'"
            )
    else:
        if order.status in {"served", "cancelled"}:
            raise ConflictError(
                f"Cannot cancel order when status is '{order.status}'"
            )

    order.status = "cancelled"
    cleanup_order_push_subscriptions(order.order_id)
    sync_food_court_order_status(order.fc_order_id)
    if order.fc_order_id:
        sync_food_court_order_payment_status(order.fc_order_id)
    db.session.commit()
    return order


def _find_order_by_token(cafe_id: int, token_input: str) -> Order | None:
    cleaned = (token_input or "").strip().upper()
    if not cleaned:
        return None
    today = _utcnow().date()

    # Exact token_label match (preferring today's orders first, then most recent)
    order = (
        Order.query.options(joinedload(Order.items).joinedload(OrderItem.addons))
        .filter(
            Order.cafe_id == cafe_id,
            func.upper(Order.token_label) == cleaned,
        )
        .order_by(Order.token_date.desc(), Order.order_id.desc())
        .first()
    )
    if order is not None:
        return order

    # Allow numeric shortcut (e.g. "23" matching token_no == 23 today)
    if cleaned.isdigit():
        num = int(cleaned)
        order = (
            Order.query.options(joinedload(Order.items).joinedload(OrderItem.addons))
            .filter(
                Order.cafe_id == cafe_id,
                Order.token_date == today,
                Order.token_no == num,
            )
            .order_by(Order.order_id.desc())
            .first()
        )
        if order is not None:
            return order

    return None


def verify_stall_pickup(
    *,
    cafe_id: int,
    token_label: str,
    pickup_code: str,
    actor_user,
) -> Order:
    """Verify a stall order's token_label and 4-digit pickup_code before counter handover."""
    order = _find_order_by_token(cafe_id, token_label)
    if order is None:
        raise NotFoundError(f"Order with token '{token_label}' was not found for this stall")

    now = _utcnow()
    locked_until = _aware(order.pickup_verify_locked_until)
    if locked_until is not None and now < locked_until:
        wait_seconds = max(1, int((locked_until - now).total_seconds()))
        raise APIError(
            f"Too many failed pickup verification attempts for {order.token_label}. Try again in {wait_seconds} seconds.",
            status_code=429,
            details={"code": "PICKUP_VERIFY_RATE_LIMITED", "retry_after_seconds": wait_seconds},
        )

    if order.status != "ready":
        raise ConflictError(
            f"Order {order.token_label or order.order_id} is '{order.status}', not 'ready' for handover."
        )

    expected = str(order.pickup_code or "").strip()
    supplied = str(pickup_code or "").strip()
    if not expected or not secrets.compare_digest(expected, supplied):
        attempts = int(order.pickup_verify_attempts or 0) + 1
        order.pickup_verify_attempts = attempts
        if attempts >= MAX_PICKUP_VERIFY_ATTEMPTS:
            order.pickup_verify_locked_until = now + timedelta(
                seconds=PICKUP_VERIFY_LOCKOUT_SECONDS
            )
        audit = AuditLog(
            actor_id=actor_user.user_id if actor_user else None,
            actor_email=actor_user.email if actor_user else None,
            cafe_id=cafe_id,
            action="pickup_verify_failed",
            target_type="order",
            target_id=order.order_id,
            details={
                "actor_role": actor_user.role if actor_user else None,
                "token_label": order.token_label,
                "attempts": attempts,
                "locked": attempts >= MAX_PICKUP_VERIFY_ATTEMPTS,
            },
        )
        db.session.add(audit)
        db.session.commit()
        current_app.logger.warning(
            "Failed pickup code attempt for cafe_id=%s order_id=%s token=%s attempt=%s",
            cafe_id,
            order.order_id,
            order.token_label,
            attempts,
        )
        if attempts >= MAX_PICKUP_VERIFY_ATTEMPTS:
            raise APIError(
                f"Incorrect pickup code. Too many failed attempts — verification locked for {PICKUP_VERIFY_LOCKOUT_SECONDS // 60} minutes.",
                status_code=429,
                details={
                    "code": "PICKUP_VERIFY_RATE_LIMITED",
                    "retry_after_seconds": PICKUP_VERIFY_LOCKOUT_SECONDS,
                },
            )
        raise APIError(
            "Incorrect 4-digit pickup code.",
            status_code=400,
            details={
                "code": "INVALID_PICKUP_CODE",
                "attempts_remaining": MAX_PICKUP_VERIFY_ATTEMPTS - attempts,
            },
        )

    order.pickup_verify_attempts = 0
    order.pickup_verify_locked_until = None
    db.session.commit()
    return order


def handover_stall_order(*, cafe_id: int, order_id: int, actor_user) -> Order:
    """Complete handover of a 'ready' stall order (requiring counter payment collection first if unpaid)."""
    order = get_cafe_order(cafe_id, order_id)
    if order.status != "ready":
        raise ConflictError(
            f"Cannot hand over order {order.token_label or order.order_id} while status is '{order.status}'. Order must be 'ready'."
        )

    if order.payment_mode == "counter" and order.payment_status != "paid":
        raise ConflictError(
            "Collect counter payment (mark order as paid) before handing over."
        )

    if order.payment_status != "paid":
        raise ConflictError(
            "Payment must be completed before handing over this order."
        )

    now = _utcnow()
    order.status = "served"
    if order.ready_at is None:
        order.ready_at = now
    order.handed_over_at = now
    order.handed_over_by = actor_user.user_id if actor_user else None

    db.session.add(
        AuditLog(
            actor_id=actor_user.user_id if actor_user else None,
            actor_email=actor_user.email if actor_user else None,
            cafe_id=cafe_id,
            action="stall_order_handover",
            target_type="order",
            target_id=order.order_id,
            details={
                "actor_role": actor_user.role if actor_user else None,
                "token_label": order.token_label,
            },
        )
    )
    sync_food_court_order_status(order.fc_order_id)
    cleanup_order_push_subscriptions(order.order_id)
    db.session.commit()
    return get_cafe_order(cafe_id, order.order_id)
