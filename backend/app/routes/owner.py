from datetime import datetime, timedelta, timezone
from decimal import Decimal

from flask import Blueprint, g, request
from sqlalchemy import func

from app.extensions import db
from app.models.addon import Addon, AddonGroup
from app.models.category import Category
from app.models.discount import Discount
from app.models.menu_item import MenuItem
from app.models.order import Order, OrderItem, OrderItemAddon
from app.models.user import User
from app.routes.admin import register_shared_routes
from app.routes.auth import owner_login_handler
from app.schemas.discount_schema import DiscountCreateSchema, DiscountUpdateSchema
from app.services.subscription_service import (
    check_cafe_plan_limit,
    check_cafe_write_allowed,
    get_latest_cafe_subscription,
    is_subscription_read_only,
)
from app.utils.decorators import role_required
from app.utils.error_handlers import BadRequestError, ConflictError, NotFoundError, UnprocessableError
from app.utils.helpers import get_json_body, parse_optional_bool, parse_pagination, quantize_money

owner_bp = Blueprint("owner", __name__, url_prefix="/owner")

discount_create_schema = DiscountCreateSchema()
discount_update_schema = DiscountUpdateSchema()


# ---------------------------------------------------------------------------
# Owner Dashboard & Analytics
# ---------------------------------------------------------------------------
@owner_bp.get("/dashboard")
@role_required("owner", "manager")
def owner_dashboard():
    cafe_id = g.current_cafe_id
    today_start = datetime.now(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    orders = Order.query.filter_by(cafe_id=cafe_id).all()
    total_orders = len(orders)
    pending_orders = sum(1 for o in orders if o.status == "pending")
    preparing_orders = sum(1 for o in orders if o.status == "preparing")
    ready_orders = sum(1 for o in orders if o.status == "ready")
    served_orders = sum(1 for o in orders if o.status == "served")
    cancelled_orders = sum(1 for o in orders if o.status == "cancelled")
    active_orders = pending_orders + preparing_orders + ready_orders

    non_cancelled = [o for o in orders if o.status != "cancelled"]
    unpaid_orders = sum(1 for o in non_cancelled if o.payment_status != "paid")

    total_revenue = sum(
        (Decimal(str(o.total)) for o in non_cancelled), Decimal("0.00")
    )
    paid_revenue = sum(
        (Decimal(str(o.total)) for o in non_cancelled if o.payment_status == "paid"),
        Decimal("0.00"),
    )
    pending_payment_amount = sum(
        (Decimal(str(o.total)) for o in non_cancelled if o.payment_status != "paid"),
        Decimal("0.00"),
    )

    def _is_today(dt: datetime | None) -> bool:
        if dt is None:
            return False
        aware = dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
        return aware >= today_start

    today_orders_list = [o for o in orders if _is_today(o.created_at)]
    today_non_cancelled = [o for o in today_orders_list if o.status != "cancelled"]
    today_revenue = sum(
        (Decimal(str(o.total)) for o in today_non_cancelled), Decimal("0.00")
    )

    total_categories = Category.query.filter_by(cafe_id=cafe_id).count()
    active_categories = Category.query.filter_by(cafe_id=cafe_id, is_active=True).count()
    total_items = MenuItem.query.filter_by(cafe_id=cafe_id, is_deleted=False).count()
    available_items = MenuItem.query.filter_by(
        cafe_id=cafe_id, is_deleted=False, is_available=True
    ).count()
    out_of_stock_items = total_items - available_items
    out_of_stock_addons = (
        Addon.query.join(AddonGroup, Addon.group_id == AddonGroup.group_id)
        .filter(AddonGroup.cafe_id == cafe_id, Addon.is_available.is_(False))
        .count()
    )

    users = User.query.filter_by(cafe_id=cafe_id).all()
    total_users = len(users)
    active_users = sum(1 for u in users if u.is_active)

    total_discounts = Discount.query.filter_by(cafe_id=cafe_id).count()
    active_discounts = Discount.query.filter_by(cafe_id=cafe_id, is_active=True).count()

    return {
        "cafe_id": cafe_id,
        "orders": {
            "total": total_orders,
            "active": active_orders,
            "pending": pending_orders,
            "preparing": preparing_orders,
            "ready": ready_orders,
            "served": served_orders,
            "cancelled": cancelled_orders,
            "unpaid": unpaid_orders,
            "today_total": len(today_orders_list),
        },
        "revenue": {
            "currency": g.current_cafe.currency,
            "total_revenue": float(quantize_money(total_revenue)),
            "paid_revenue": float(quantize_money(paid_revenue)),
            "pending_payment_amount": float(quantize_money(pending_payment_amount)),
            "today_revenue": float(quantize_money(today_revenue)),
        },
        "menu": {
            "total_categories": total_categories,
            "active_categories": active_categories,
            "total_items": total_items,
            "available_items": available_items,
            "out_of_stock_items": out_of_stock_items,
            "out_of_stock_addons": out_of_stock_addons,
        },
        "staff": {
            "total_users": total_users,
            "active_users": active_users,
            "owners": sum(1 for u in users if u.role == "owner"),
            "managers": sum(1 for u in users if u.role == "manager"),
            "staff": sum(1 for u in users if u.role == "staff"),
        },
        "discounts": {
            "total": total_discounts,
            "active": active_discounts,
        },
    }, 200


@owner_bp.get("/analytics/top-items")
@role_required("owner", "manager")
def owner_top_items():
    cafe_id = g.current_cafe_id
    raw_limit = request.args.get("limit", "10")
    raw_days = request.args.get("days", "30")

    try:
        limit = int(raw_limit)
    except ValueError as exc:
        raise BadRequestError("Query parameter 'limit' must be an integer") from exc
    if limit < 1 or limit > 100:
        raise BadRequestError("Query parameter 'limit' must be between 1 and 100")

    try:
        days = int(raw_days)
    except ValueError as exc:
        raise BadRequestError("Query parameter 'days' must be an integer") from exc
    if days < 1 or days > 3650:
        raise BadRequestError("Query parameter 'days' must be between 1 and 3650")

    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    addon_totals_subq = (
        db.session.query(
            OrderItemAddon.order_item_id.label("order_item_id"),
            func.coalesce(func.sum(OrderItemAddon.price_snapshot), 0).label("addons_unit_sum"),
        )
        .group_by(OrderItemAddon.order_item_id)
        .subquery()
    )

    rows = (
        db.session.query(
            OrderItem.item_id,
            OrderItem.item_name_snapshot,
            func.sum(OrderItem.quantity).label("quantity_sold"),
            func.count(func.distinct(Order.order_id)).label("order_count"),
            func.sum(
                (OrderItem.unit_price_snapshot + func.coalesce(addon_totals_subq.c.addons_unit_sum, 0))
                * OrderItem.quantity
            ).label("revenue"),
        )
        .join(Order, OrderItem.order_id == Order.order_id)
        .outerjoin(
            addon_totals_subq,
            addon_totals_subq.c.order_item_id == OrderItem.order_item_id,
        )
        .filter(
            Order.cafe_id == cafe_id,
            Order.status != "cancelled",
            Order.created_at >= cutoff,
        )
        .group_by(OrderItem.item_id, OrderItem.item_name_snapshot)
        .order_by(func.sum(OrderItem.quantity).desc(), func.sum(OrderItem.unit_price_snapshot * OrderItem.quantity).desc())
        .limit(limit)
        .all()
    )

    top_items = [
        {
            "item_id": row.item_id,
            "item_name": row.item_name_snapshot,
            "quantity_sold": int(row.quantity_sold or 0),
            "order_count": int(row.order_count or 0),
            "revenue": float(quantize_money(row.revenue or 0)),
        }
        for row in rows
    ]
    return {
        "days": days,
        "limit": limit,
        "top_items": top_items,
    }, 200


# ---------------------------------------------------------------------------
# Discounts (Shared handlers mounted on /owner and /manager)
# ---------------------------------------------------------------------------
@role_required("owner", "manager")
def list_discounts_handler():
    limit, offset = parse_pagination(default_limit=50, max_limit=200)
    is_active = parse_optional_bool(request.args.get("is_active"), "is_active")

    query = Discount.query.filter_by(cafe_id=g.current_cafe_id)
    if is_active is not None:
        query = query.filter(Discount.is_active.is_(is_active))

    total = query.count()
    discounts = (
        query.order_by(Discount.discount_id.desc()).limit(limit).offset(offset).all()
    )
    return {
        "discounts": [d.to_dict() for d in discounts],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@role_required("owner", "manager")
def create_discount_handler():
    check_cafe_plan_limit(g.current_cafe_id, "discounts")
    payload = discount_create_schema.load(get_json_body())

    existing = Discount.query.filter_by(
        cafe_id=g.current_cafe_id, code=payload["code"]
    ).first()
    if existing is not None:
        raise ConflictError(f"Discount code '{payload['code']}' already exists")

    discount = Discount(
        cafe_id=g.current_cafe_id,
        code=payload["code"],
        type=payload["type"],
        value=payload["value"],
        min_order_amount=payload.get("min_order_amount", Decimal("0.00")),
        max_discount=payload.get("max_discount"),
        valid_from=payload.get("valid_from"),
        valid_to=payload.get("valid_to"),
        usage_limit=payload.get("usage_limit"),
        used_count=0,
        is_active=payload.get("is_active", True),
    )
    db.session.add(discount)
    db.session.commit()
    return {"discount": discount.to_dict()}, 201


@role_required("owner", "manager")
def get_discount_handler(discount_id: int):
    discount = Discount.query.filter_by(
        cafe_id=g.current_cafe_id, discount_id=discount_id
    ).first()
    if discount is None:
        raise NotFoundError("Discount not found")
    return {"discount": discount.to_dict()}, 200


@role_required("owner", "manager")
def update_discount_handler(discount_id: int):
    check_cafe_write_allowed(g.current_cafe_id)
    payload = discount_update_schema.load(get_json_body())
    discount = Discount.query.filter_by(
        cafe_id=g.current_cafe_id, discount_id=discount_id
    ).first()
    if discount is None:
        raise NotFoundError("Discount not found")

    if "code" in payload and payload["code"] != discount.code:
        duplicate = Discount.query.filter(
            Discount.cafe_id == g.current_cafe_id,
            Discount.code == payload["code"],
            Discount.discount_id != discount.discount_id,
        ).first()
        if duplicate is not None:
            raise ConflictError(f"Discount code '{payload['code']}' already exists")

    merged_type = payload.get("type", discount.type)
    merged_value = payload.get("value", discount.value)
    if merged_type == "percent" and Decimal(str(merged_value)) > Decimal("100"):
        raise UnprocessableError("Percentage discount cannot exceed 100")

    merged_from = payload.get("valid_from", discount.valid_from)
    merged_to = payload.get("valid_to", discount.valid_to)
    if merged_from is not None and merged_to is not None:
        from_utc = merged_from if merged_from.tzinfo else merged_from.replace(tzinfo=timezone.utc)
        to_utc = merged_to if merged_to.tzinfo else merged_to.replace(tzinfo=timezone.utc)
        if to_utc < from_utc:
            raise UnprocessableError("valid_to must be >= valid_from")

    for field in (
        "code",
        "type",
        "value",
        "min_order_amount",
        "max_discount",
        "valid_from",
        "valid_to",
        "usage_limit",
        "is_active",
    ):
        if field in payload:
            setattr(discount, field, payload[field])

    db.session.commit()
    return {"discount": discount.to_dict()}, 200


@role_required("owner")
def delete_discount_handler(discount_id: int):
    discount = Discount.query.filter_by(
        cafe_id=g.current_cafe_id, discount_id=discount_id
    ).first()
    if discount is None:
        raise NotFoundError("Discount not found")
    db.session.delete(discount)
    db.session.commit()
    return {"message": "Discount deleted"}, 200


@owner_bp.get("/subscription")
@role_required("owner", "manager")
def owner_subscription_status():
    sub = get_latest_cafe_subscription(g.current_cafe_id)
    return {
        "subscription": sub.to_dict(include_plan=True) if sub else None,
        "is_read_only": is_subscription_read_only(sub),
    }, 200


owner_bp.add_url_rule("/discounts", view_func=list_discounts_handler, methods=["GET"])
owner_bp.add_url_rule("/discounts", view_func=create_discount_handler, methods=["POST"])
owner_bp.add_url_rule(
    "/discounts/<int:discount_id>", view_func=get_discount_handler, methods=["GET"]
)
owner_bp.add_url_rule(
    "/discounts/<int:discount_id>", view_func=update_discount_handler, methods=["PATCH"]
)
owner_bp.add_url_rule(
    "/discounts/<int:discount_id>", view_func=delete_discount_handler, methods=["DELETE"]
)

register_shared_routes(
    owner_bp,
    include_register=True,
    include_cafe_patch=True,
    users_prefix="/staff",
    allow_user_write=True,
    login_view_func=owner_login_handler,
)
