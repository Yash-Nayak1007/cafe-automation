from datetime import datetime, timezone
from decimal import Decimal

from flask import Blueprint, Response, current_app, g
from sqlalchemy import or_
from sqlalchemy.orm import joinedload

from app.models.cafe import Cafe
from app.models.order import Order, OrderItem
from app.routes.admin import register_shared_routes
from app.routes.auth import stall_login_handler
from app.routes.owner import (
    create_discount_handler,
    disable_owner_payment_gateway_handler,
    get_discount_handler,
    get_owner_payment_gateway_handler,
    list_discounts_handler,
    save_owner_payment_gateway_handler,
    test_owner_payment_gateway_handler,
    update_discount_handler,
)
from app.schemas.order_schema import StallPickupVerifySchema
from app.services.order_service import (
    handover_stall_order,
    sort_orders_for_queue,
    verify_stall_pickup,
)
from app.services.qr_service import build_stall_qr_url, generate_qr_png_bytes
from app.utils.decorators import role_required
from app.utils.error_handlers import ForbiddenError
from app.utils.helpers import get_json_body, quantize_money

stall_bp = Blueprint("stall", __name__, url_prefix="/stall")
pickup_verify_schema = StallPickupVerifySchema()


def _ensure_stall_cafe() -> Cafe:
    cafe = g.current_cafe
    if cafe is None or not cafe.is_stall:
        raise ForbiddenError("Stall endpoints are only available for food court stall accounts")
    return cafe


def _frontend_base_url() -> str:
    return (current_app.config.get("FRONTEND_URL") or "http://localhost:5173").rstrip("/")


@stall_bp.get("/qr")
@role_required("owner", "manager", "staff")
def get_stall_qr():
    cafe = _ensure_stall_cafe()
    qr_url = build_stall_qr_url(_frontend_base_url(), cafe.cafe_id)
    return {
        "stall": cafe.to_dict(),
        "qr_url": qr_url,
        "png_url": f"/stall/qr/png",
    }, 200


@stall_bp.get("/qr/png")
@role_required("owner", "manager", "staff")
def download_stall_qr_png():
    cafe = _ensure_stall_cafe()
    qr_url = build_stall_qr_url(_frontend_base_url(), cafe.cafe_id)
    png_bytes = generate_qr_png_bytes(qr_url)
    return Response(
        png_bytes,
        mimetype="image/png",
        headers={
            "Content-Disposition": f'inline; filename="stall-{cafe.cafe_id}-qr.png"',
            "Cache-Control": "no-store",
        },
    )


@stall_bp.get("/orders/queue")
@role_required("owner", "manager", "staff")
def get_stall_orders_queue():
    cafe = _ensure_stall_cafe()
    orders = (
        Order.query.options(joinedload(Order.items).joinedload(OrderItem.addons))
        .filter(
            Order.cafe_id == cafe.cafe_id,
            Order.status.in_(("pending", "preparing", "ready")),
            or_(Order.payment_mode != "online", Order.payment_status == "paid"),
        )
        .all()
    )
    prioritise_paid = bool(True if cafe.prioritise_paid_orders is None else cafe.prioritise_paid_orders)
    sorted_orders = sort_orders_for_queue(orders, prioritise_paid)
    return {
        "pending": [o.to_dict(include_items=True) for o in sorted_orders if o.status == "pending"],
        "preparing": [o.to_dict(include_items=True) for o in sorted_orders if o.status == "preparing"],
        "ready": [o.to_dict(include_items=True) for o in sorted_orders if o.status == "ready"],
        "prioritise_paid_orders": prioritise_paid,
    }, 200


@stall_bp.post("/orders/verify-pickup")
@role_required("owner", "manager", "staff")
def verify_stall_order_pickup():
    cafe = _ensure_stall_cafe()
    payload = pickup_verify_schema.load(get_json_body())
    order = verify_stall_pickup(
        cafe_id=cafe.cafe_id,
        token_label=payload["token_label"],
        pickup_code=payload["pickup_code"],
        actor_user=g.current_user,
    )
    return {
        "verified": True,
        "requires_payment_collection": (
            order.payment_mode == "counter" and order.payment_status != "paid"
        ),
        "order": order.to_dict(include_items=True, include_pickup_code=False),
    }, 200


@stall_bp.patch("/orders/<int:order_id>/handover")
@role_required("owner", "manager", "staff")
def handover_stall_order_route(order_id: int):
    cafe = _ensure_stall_cafe()
    order = handover_stall_order(
        cafe_id=cafe.cafe_id,
        order_id=order_id,
        actor_user=g.current_user,
    )
    return {"order": order.to_dict(include_items=True, include_pickup_code=False)}, 200


@stall_bp.get("/today")
@role_required("owner", "manager", "staff")
def get_stall_today_summary():
    cafe = _ensure_stall_cafe()
    now_utc = datetime.now(timezone.utc)
    today_start = now_utc.replace(hour=0, minute=0, second=0, microsecond=0)

    orders = Order.query.filter(Order.cafe_id == cafe.cafe_id).all()
    today_orders = []
    for o in orders:
        created = o.created_at
        if created is None:
            continue
        aware = created if created.tzinfo is not None else created.replace(tzinfo=timezone.utc)
        if aware >= today_start:
            today_orders.append(o)

    non_cancelled = [o for o in today_orders if o.status != "cancelled"]
    paid_orders = [o for o in non_cancelled if o.payment_status == "paid"]
    online_orders = [o for o in non_cancelled if (o.payment_method == "razorpay" or getattr(o, "payment_mode", "online") == "online")]
    counter_orders = [o for o in non_cancelled if getattr(o, "payment_mode", None) == "counter"]

    total_sales = sum((Decimal(str(o.total)) for o in non_cancelled), Decimal("0.00"))
    paid_sales = sum((Decimal(str(o.total)) for o in paid_orders), Decimal("0.00"))
    counter_collected_sales = sum(
        (Decimal(str(o.total)) for o in counter_orders if o.payment_status == "paid"),
        Decimal("0.00"),
    )
    counter_pending_sales = sum(
        (Decimal(str(o.total)) for o in counter_orders if o.payment_status != "paid"),
        Decimal("0.00"),
    )

    return {
        "date": now_utc.date().isoformat(),
        "stall": cafe.to_dict(),
        "summary": {
            "order_count": len(non_cancelled),
            "active_count": sum(1 for o in non_cancelled if o.status in ("pending", "preparing", "ready")),
            "served_count": sum(1 for o in today_orders if o.status == "served"),
            "cancelled_count": sum(1 for o in today_orders if o.status == "cancelled"),
            "total_sales": float(quantize_money(total_sales)),
            "paid_count": len(paid_orders),
            "paid_sales": float(quantize_money(paid_sales)),
            "online_count": len(online_orders),
            "counter_count": len(counter_orders),
            "counter_collected_sales": float(quantize_money(counter_collected_sales)),
            "counter_pending_sales": float(quantize_money(counter_pending_sales)),
        },
    }, 200


# Reuse shared discounts (read/create/update)
stall_bp.add_url_rule("/discounts", view_func=list_discounts_handler, methods=["GET"])
stall_bp.add_url_rule("/discounts", view_func=create_discount_handler, methods=["POST"])
stall_bp.add_url_rule("/discounts/<int:discount_id>", view_func=get_discount_handler, methods=["GET"])
stall_bp.add_url_rule("/discounts/<int:discount_id>", view_func=update_discount_handler, methods=["PATCH"])

# Per-stall payment gateway config (owner-only)
stall_bp.add_url_rule(
    "/payment-gateway", view_func=get_owner_payment_gateway_handler, methods=["GET"]
)
stall_bp.add_url_rule(
    "/payment-gateway", view_func=save_owner_payment_gateway_handler, methods=["PUT"]
)
stall_bp.add_url_rule(
    "/payment-gateway/test", view_func=test_owner_payment_gateway_handler, methods=["POST"]
)
stall_bp.add_url_rule(
    "/payment-gateway/disable",
    view_func=disable_owner_payment_gateway_handler,
    methods=["POST"],
)

# Reuse all existing auth, cafe, staff (max 3 enforced), menu, variants, add-ons, and order handlers
register_shared_routes(
    stall_bp,
    include_register=False,
    include_cafe_patch=True,
    users_prefix="/staff",
    allow_user_write=True,
    login_view_func=stall_login_handler,
)
