from flask import Blueprint, current_app, request
from sqlalchemy import or_
from sqlalchemy.orm import joinedload

from app.models.addon import AddonGroup
from app.models.cafe import Cafe
from app.models.cafe_table import CafeTable
from app.models.category import Category
from app.models.menu_item import MenuItem
from app.models.order import Order, OrderItem
from app.schemas.order_schema import CustomerOrderCreateSchema, OrderQuoteSchema
from app.schemas.payment_schema import (
    PaymentCreateOrderSchema,
    PaymentFailedSchema,
    PaymentVerifySchema,
)
from app.services.notification_service import subscribe_order_push
from app.services.order_service import (
    cancel_order,
    get_cafe_order,
    place_order,
    switch_order_to_counter,
)
from app.services.payment_service import PaymentService
from app.services.pricing_service import calculate_order_quote, ensure_cafe_orderable
from app.utils.error_handlers import BadRequestError, NotFoundError
from app.utils.helpers import (
    get_json_body,
    parse_optional_bool,
    parse_optional_int,
    parse_pagination,
)

customer_bp = Blueprint("customer", __name__, url_prefix="/customer")

order_quote_schema = OrderQuoteSchema()
customer_order_create_schema = CustomerOrderCreateSchema()
payment_create_order_schema = PaymentCreateOrderSchema()
payment_verify_schema = PaymentVerifySchema()
payment_failed_schema = PaymentFailedSchema()


def _get_active_cafe(cafe_id: int) -> Cafe:
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    return ensure_cafe_orderable(cafe)


def _public_cafe_dict(cafe: Cafe) -> dict:
    payload = {
        "cafe_id": cafe.cafe_id,
        "food_court_id": cafe.food_court_id,
        "outlet_type": cafe.outlet_type or ("stall" if cafe.food_court_id else "cafe"),
        "token_prefix": cafe.token_prefix or "A",
        "name": cafe.name,
        "slug": cafe.slug,
        "phone": cafe.phone,
        "address": cafe.address,
        "cuisine": cafe.cuisine,
        "logo_url": cafe.logo_url,
        "is_open": cafe.is_open,
        "status": cafe.status,
        "currency": cafe.currency,
        "tax_percent": float(cafe.tax_percent) if cafe.tax_percent is not None else 0.0,
        "online_incentive_type": cafe.online_incentive_type or "none",
        "online_incentive_value": float(cafe.online_incentive_value)
        if cafe.online_incentive_value is not None
        else 0.0,
        "online_incentive_cap": float(cafe.online_incentive_cap)
        if cafe.online_incentive_cap is not None
        else None,
        "prioritise_paid_orders": bool(
            True if cafe.prioritise_paid_orders is None else cafe.prioritise_paid_orders
        ),
        "online_payment_available": cafe.online_payment_available,
    }
    if cafe.food_court is not None:
        payload["food_court"] = {
            "food_court_id": cafe.food_court.food_court_id,
            "name": cafe.food_court.name,
            "slug": cafe.food_court.slug,
        }
    return payload


@customer_bp.get("/cafes")
def list_cafes():
    limit, offset = parse_pagination(default_limit=20, max_limit=100)
    search = request.args.get("search")
    outlet_type = (request.args.get("outlet_type") or "cafe").strip().lower()

    query = Cafe.query.filter(
        Cafe.is_active.is_(True),
        Cafe.status.in_(("active", "suspended")),
        Cafe.block_customer_orders.is_(False),
    )
    if outlet_type in ("cafe", "stall"):
        query = query.filter(Cafe.outlet_type == outlet_type)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(Cafe.name.ilike(pattern), Cafe.slug.ilike(pattern), Cafe.address.ilike(pattern))
        )

    total = query.count()
    cafes = query.order_by(Cafe.cafe_id.asc()).limit(limit).offset(offset).all()
    return {
        "cafes": [_public_cafe_dict(c) for c in cafes],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@customer_bp.get("/cafes/<int:cafe_id>")
def get_cafe_details(cafe_id: int):
    cafe = _get_active_cafe(cafe_id)
    payload = _public_cafe_dict(cafe)
    table_no = (request.args.get("table") or request.args.get("table_no") or "").strip()
    if table_no:
        table_row = CafeTable.query.filter_by(cafe_id=cafe.cafe_id, table_no=table_no).first()
        if table_row is not None and not table_row.is_active:
            payload["table_valid"] = False
            payload["table_message"] = f"Table {table_no} is currently disabled."
        else:
            payload["table_valid"] = True
    return {"cafe": payload}, 200


@customer_bp.get("/cafes/<int:cafe_id>/menu")
def get_cafe_menu(cafe_id: int):
    cafe = _get_active_cafe(cafe_id)
    category_filter = parse_optional_int(request.args.get("category_id"), "category_id")
    is_veg_filter = parse_optional_bool(request.args.get("is_veg"), "is_veg")
    available_only = parse_optional_bool(request.args.get("available_only"), "available_only")
    search = request.args.get("search")

    cat_query = Category.query.filter_by(cafe_id=cafe.cafe_id, is_active=True)
    if category_filter is not None:
        cat_query = cat_query.filter(Category.category_id == category_filter)

    categories = cat_query.order_by(
        Category.display_order.asc(), Category.category_id.asc()
    ).all()
    active_category_ids = [c.category_id for c in categories]

    items_by_category: dict[int, list[dict]] = {cid: [] for cid in active_category_ids}
    if active_category_ids:
        item_query = (
            MenuItem.query.options(
                joinedload(MenuItem.category),
                joinedload(MenuItem.variants),
                joinedload(MenuItem.addon_groups).joinedload(AddonGroup.addons),
            )
            .filter(
                MenuItem.cafe_id == cafe.cafe_id,
                MenuItem.is_deleted.is_(False),
                MenuItem.category_id.in_(active_category_ids),
            )
        )
        if is_veg_filter is not None:
            item_query = item_query.filter(MenuItem.is_veg.is_(is_veg_filter))
        if available_only is True:
            item_query = item_query.filter(MenuItem.is_available.is_(True))
        if search:
            pattern = f"%{search.strip()}%"
            item_query = item_query.filter(
                or_(MenuItem.name.ilike(pattern), MenuItem.description.ilike(pattern))
            )

        items = item_query.order_by(MenuItem.item_id.asc()).all()
        for item in items:
            item_dict = item.to_dict(include_relations=True, include_schedule=True)
            if available_only is True and not item_dict.get("is_orderable", False):
                continue
            items_by_category[item.category_id].append(item_dict)

    menu_categories = []
    for category in categories:
        cat_dict = category.to_dict()
        cat_dict["items"] = items_by_category.get(category.category_id, [])
        menu_categories.append(cat_dict)

    return {
        "cafe": _public_cafe_dict(cafe),
        "categories": menu_categories,
    }, 200


@customer_bp.get("/cafes/<int:cafe_id>/items/<int:item_id>")
def get_menu_item_details(cafe_id: int, item_id: int):
    _get_active_cafe(cafe_id)
    item = (
        MenuItem.query.options(
            joinedload(MenuItem.category),
            joinedload(MenuItem.variants),
            joinedload(MenuItem.addon_groups).joinedload(AddonGroup.addons),
        )
        .join(Category, MenuItem.category_id == Category.category_id)
        .filter(
            MenuItem.cafe_id == cafe_id,
            MenuItem.item_id == item_id,
            MenuItem.is_deleted.is_(False),
            Category.is_active.is_(True),
        )
        .first()
    )
    if item is None:
        raise NotFoundError("Menu item not found")
    return {"item": item.to_dict(include_relations=True, include_schedule=True)}, 200


@customer_bp.post("/cafes/<int:cafe_id>/orders/quote")
def quote_order(cafe_id: int):
    cafe = _get_active_cafe(cafe_id)
    payload = order_quote_schema.load(get_json_body())
    quote = calculate_order_quote(
        cafe=cafe,
        items_payload=payload["items"],
        discount_code=payload.get("discount_code"),
        payment_mode=payload.get("payment_mode"),
    )
    return {"quote": quote.to_dict()}, 200


@customer_bp.post("/cafes/<int:cafe_id>/orders")
def create_cafe_order(cafe_id: int):
    cafe = _get_active_cafe(cafe_id)
    payload = customer_order_create_schema.load(get_json_body())
    if payload.get("cafe_id") is not None and payload["cafe_id"] != cafe_id:
        raise BadRequestError("Payload cafe_id does not match URL cafe_id")
    order = place_order(cafe, payload)
    return {"order": order.to_dict(include_items=True, include_pickup_code=True)}, 201


@customer_bp.post("/orders")
def create_order_with_body_cafe():
    payload = customer_order_create_schema.load(get_json_body())
    cafe_id = payload.get("cafe_id")
    if cafe_id is None:
        raise BadRequestError("cafe_id is required in request body")
    cafe = _get_active_cafe(cafe_id)
    order = place_order(cafe, payload)
    return {"order": order.to_dict(include_items=True, include_pickup_code=True)}, 201


@customer_bp.get("/cafes/<int:cafe_id>/orders")
def lookup_customer_orders(cafe_id: int):
    _get_active_cafe(cafe_id)
    limit, offset = parse_pagination(default_limit=20, max_limit=100)
    customer_phone = request.args.get("customer_phone") or request.args.get("phone")
    table_no = request.args.get("table_no") or request.args.get("table")

    if not customer_phone and not table_no:
        raise BadRequestError(
            "Provide 'customer_phone' or 'table_no' query parameter to look up orders"
        )

    query = Order.query.filter_by(cafe_id=cafe_id)
    if customer_phone:
        query = query.filter(Order.customer_phone == customer_phone.strip())
    if table_no:
        query = query.filter(Order.table_no == table_no.strip())

    total = query.count()
    orders = (
        query.options(joinedload(Order.items).joinedload(OrderItem.addons))
        .order_by(Order.created_at.desc(), Order.order_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "orders": [o.to_dict(include_items=True, include_pickup_code=True) for o in orders],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@customer_bp.get("/cafes/<int:cafe_id>/orders/<int:order_id>")
def get_customer_order(cafe_id: int, order_id: int):
    _get_active_cafe(cafe_id)
    order = get_cafe_order(cafe_id, order_id)
    return {"order": order.to_dict(include_items=True, include_pickup_code=True)}, 200


@customer_bp.post("/cafes/<int:cafe_id>/orders/<int:order_id>/cancel")
def cancel_customer_order(cafe_id: int, order_id: int):
    _get_active_cafe(cafe_id)
    order = get_cafe_order(cafe_id, order_id)
    order = cancel_order(order, customer_only=True)
    return {"order": order.to_dict(include_items=True, include_pickup_code=True)}, 200


@customer_bp.post("/cafes/<int:cafe_id>/orders/<int:order_id>/switch-to-counter")
def switch_customer_order_to_counter(cafe_id: int, order_id: int):
    _get_active_cafe(cafe_id)
    order = get_cafe_order(cafe_id, order_id)
    updated = switch_order_to_counter(order)
    return {"order": updated.to_dict(include_items=True, include_pickup_code=True)}, 200


# ---------------------------------------------------------------------------
# PAYMENT GATEWAY ENDPOINTS (Per-Cafe Razorpay Standard Checkout)
# ---------------------------------------------------------------------------
@customer_bp.get("/cafes/<int:cafe_id>/payments/razorpay/status")
def get_cafe_razorpay_gateway_status(cafe_id: int):
    """Public check returning whether this specific cafe has a verified Razorpay gateway."""
    cafe = _get_active_cafe(cafe_id)
    return {"gateway": PaymentService.get_cafe_gateway_status(cafe.cafe_id)}, 200


@customer_bp.get("/payments/razorpay/status")
def get_razorpay_gateway_status():
    """Per-cafe status when ?cafe_id= is supplied; never falls back to platform keys."""
    cafe_id = parse_optional_int(request.args.get("cafe_id"), "cafe_id")
    if cafe_id is not None:
        cafe = _get_active_cafe(cafe_id)
        return {"gateway": PaymentService.get_cafe_gateway_status(cafe.cafe_id)}, 200
    return {
        "gateway": {
            "provider": "razorpay",
            "configured": False,
            "mock_mode": bool(current_app.config.get("RAZORPAY_MOCK_MODE", False)),
            "live_checkout_ready": False,
            "environment": "unconfigured",
            "per_cafe_required": True,
        }
    }, 200


@customer_bp.post("/cafes/<int:cafe_id>/payments/razorpay/order")
def create_razorpay_order(cafe_id: int):
    """Create a Razorpay gateway order for an existing cafe order using that cafe's keys."""
    cafe = _get_active_cafe(cafe_id)
    payload = payment_create_order_schema.load(get_json_body())
    order = get_cafe_order(cafe.cafe_id, payload["order_id"])
    gateway_data = PaymentService.create_gateway_order(cafe, order)
    return {"payment": gateway_data}, 201


@customer_bp.post("/cafes/<int:cafe_id>/payments/razorpay/verify")
def verify_razorpay_payment(cafe_id: int):
    """Verify Razorpay payment signature against that cafe's key secret and mark order paid."""
    cafe = _get_active_cafe(cafe_id)
    payload = payment_verify_schema.load(get_json_body())
    order = get_cafe_order(cafe.cafe_id, payload["order_id"])
    updated_order = PaymentService.verify_payment(
        order=order,
        razorpay_order_id=payload["razorpay_order_id"],
        razorpay_payment_id=payload["razorpay_payment_id"],
        razorpay_signature=payload["razorpay_signature"],
    )
    return {"order": updated_order.to_dict(include_items=True, include_pickup_code=True)}, 200


@customer_bp.post("/cafes/<int:cafe_id>/payments/razorpay/failed")
def record_razorpay_payment_failure(cafe_id: int):
    """Mark a pending cafe order payment as failed after Razorpay checkout failure."""
    cafe = _get_active_cafe(cafe_id)
    payload = payment_failed_schema.load(get_json_body())
    order = get_cafe_order(cafe.cafe_id, payload["order_id"])
    updated_order = PaymentService.mark_payment_failed(
        order, razorpay_order_id=payload.get("razorpay_order_id")
    )
    return {"order": updated_order.to_dict(include_items=True, include_pickup_code=True)}, 200


@customer_bp.get("/push/vapid-public-key")
def get_vapid_public_key():
    """Return configured VAPID public key for browser Web Push subscription."""
    pub = (current_app.config.get("VAPID_PUBLIC_KEY") or "").strip()
    priv = (current_app.config.get("VAPID_PRIVATE_KEY") or "").strip()
    return {
        "configured": bool(pub and priv),
        "public_key": pub if (pub and priv) else None,
    }, 200


@customer_bp.post("/orders/<int:order_id>/push-subscribe")
def subscribe_customer_order_push(order_id: int):
    """Store a browser Web Push or mobile push subscription for order ready alerts."""
    body = get_json_body()
    keys = body.get("keys") if isinstance(body.get("keys"), dict) else {}
    sub = subscribe_order_push(
        order_id=order_id,
        endpoint=body.get("endpoint"),
        p256dh=body.get("p256dh") or keys.get("p256dh"),
        auth=body.get("auth") or keys.get("auth"),
        platform=body.get("platform") or "web",
        fcm_token=body.get("fcm_token"),
    )
    return {"subscribed": True, "subscription": sub.to_dict()}, 201


@customer_bp.post("/payments/razorpay/webhook/<int:cafe_id>")
def razorpay_cafe_webhook(cafe_id: int):
    """Handle signed Razorpay webhook events strictly for a single cafe using its own webhook secret."""
    result = PaymentService.handle_cafe_webhook(
        cafe_id,
        request.get_data(),
        request.headers.get("X-Razorpay-Signature"),
    )
    return {"status": "ok", **result}, 200
