from datetime import datetime, timezone
from decimal import Decimal

from flask import Blueprint, g, request
from sqlalchemy import or_
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.addon import Addon, AddonGroup
from app.models.menu_item import MenuItem
from app.models.order import Order, OrderItem
from app.models.user import User
from app.routes.admin import register_shared_routes
from app.routes.auth import manager_login_handler
from app.routes.owner import (
    create_discount_handler,
    get_discount_handler,
    list_discounts_handler,
    update_discount_handler,
)
from app.schemas.order_schema import VALID_ORDER_STATUSES
from app.schemas.user_schema import UserActiveSchema
from app.services.order_service import sort_orders_for_queue
from app.utils.decorators import role_required
from app.utils.error_handlers import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.utils.helpers import get_json_body, parse_pagination, quantize_money

manager_bp = Blueprint("manager", __name__, url_prefix="/manager")

user_active_schema = UserActiveSchema()

ACTIVE_TICKET_STATUSES = ("pending", "preparing", "ready")


# ---------------------------------------------------------------------------
# Manager-Specific Shift, Kitchen Queue & Staff Activation Routes
# ---------------------------------------------------------------------------
@manager_bp.get("/shift-summary")
@role_required("owner", "manager", "staff")
def manager_shift_summary():
    cafe_id = g.current_cafe_id
    today_start = datetime.now(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    open_orders = (
        Order.query.filter(
            Order.cafe_id == cafe_id,
            Order.status.in_(ACTIVE_TICKET_STATUSES),
            or_(Order.payment_mode != "online", Order.payment_status == "paid"),
        )
        .order_by(Order.created_at.asc(), Order.order_id.asc())
        .all()
    )

    unpaid_orders = (
        Order.query.filter(
            Order.cafe_id == cafe_id,
            Order.status != "cancelled",
            Order.payment_status != "paid",
        )
        .order_by(Order.created_at.asc(), Order.order_id.asc())
        .all()
    )

    today_orders = (
        Order.query.filter(
            Order.cafe_id == cafe_id,
            Order.created_at >= today_start,
        )
        .all()
    )
    today_completed = sum(1 for o in today_orders if o.status == "served")
    today_cancelled = sum(1 for o in today_orders if o.status == "cancelled")
    today_revenue = sum(
        (Decimal(str(o.total)) for o in today_orders if o.status != "cancelled"),
        Decimal("0.00"),
    )

    out_of_stock_items = (
        MenuItem.query.filter_by(
            cafe_id=cafe_id, is_deleted=False, is_available=False
        )
        .order_by(MenuItem.name.asc())
        .all()
    )
    out_of_stock_addons = (
        Addon.query.join(AddonGroup, Addon.group_id == AddonGroup.group_id)
        .filter(AddonGroup.cafe_id == cafe_id, Addon.is_available.is_(False))
        .order_by(Addon.name.asc())
        .all()
    )

    unpaid_amount = sum(
        (Decimal(str(o.total)) for o in unpaid_orders), Decimal("0.00")
    )

    return {
        "cafe_id": cafe_id,
        "open_tickets": {
            "total": len(open_orders),
            "pending": sum(1 for o in open_orders if o.status == "pending"),
            "preparing": sum(1 for o in open_orders if o.status == "preparing"),
            "ready": sum(1 for o in open_orders if o.status == "ready"),
            "orders": [o.to_dict(include_items=False) for o in open_orders],
        },
        "unpaid_bills": {
            "count": len(unpaid_orders),
            "total_amount": float(quantize_money(unpaid_amount)),
            "orders": [o.to_dict(include_items=False) for o in unpaid_orders],
        },
        "today": {
            "completed_count": today_completed,
            "cancelled_count": today_cancelled,
            "revenue": float(quantize_money(today_revenue)),
        },
        "out_of_stock": {
            "items_count": len(out_of_stock_items),
            "addons_count": len(out_of_stock_addons),
            "items": [
                {
                    "item_id": item.item_id,
                    "name": item.name,
                    "category_id": item.category_id,
                }
                for item in out_of_stock_items
            ],
            "addons": [
                {
                    "addon_id": addon.addon_id,
                    "name": addon.name,
                    "group_id": addon.group_id,
                }
                for addon in out_of_stock_addons
            ],
        },
    }, 200


@manager_bp.get("/orders/queue")
@role_required("owner", "manager", "staff")
def manager_orders_queue():
    limit, offset = parse_pagination(default_limit=50, max_limit=200)
    status_filter = request.args.get("status")

    query = Order.query.filter(
        Order.cafe_id == g.current_cafe_id,
        Order.status.in_(ACTIVE_TICKET_STATUSES),
        or_(Order.payment_mode != "online", Order.payment_status == "paid"),
    )

    if status_filter:
        status_clean = status_filter.strip().lower()
        if status_clean not in VALID_ORDER_STATUSES:
            raise BadRequestError(f"Invalid status filter '{status_filter}'")
        if status_clean not in ACTIVE_TICKET_STATUSES:
            return {"orders": [], "total": 0, "limit": limit, "offset": offset}, 200
        query = query.filter(Order.status == status_clean)

    total = query.count()
    all_matching = query.options(joinedload(Order.items).joinedload(OrderItem.addons)).all()
    prioritise_paid = bool(
        True
        if getattr(g.current_cafe, "prioritise_paid_orders", None) is None
        else g.current_cafe.prioritise_paid_orders
    )
    sorted_orders = sort_orders_for_queue(all_matching, prioritise_paid)
    orders = sorted_orders[offset : offset + limit]
    return {
        "orders": [o.to_dict(include_items=True) for o in orders],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@manager_bp.patch("/staff/<int:user_id>/active")
@role_required("owner", "manager")
def manager_toggle_staff_active(user_id: int):
    payload = user_active_schema.load(get_json_body())
    target = User.query.filter_by(
        cafe_id=g.current_cafe_id, user_id=user_id
    ).first()
    if target is None:
        raise NotFoundError("User not found")

    if g.current_role == "manager" and target.role != "staff":
        raise ForbiddenError("Managers may only activate or deactivate staff accounts")

    new_active = payload["is_active"]
    if target.role == "owner" and target.is_active and not new_active:
        other_active_owners = User.query.filter(
            User.cafe_id == g.current_cafe_id,
            User.role == "owner",
            User.is_active.is_(True),
            User.user_id != target.user_id,
        ).count()
        if other_active_owners == 0:
            raise ConflictError("Cannot deactivate the last active owner")

    target.is_active = new_active
    db.session.commit()
    return {"user": target.to_dict()}, 200


# ---------------------------------------------------------------------------
# Shared Discounts (create/read/update only; no delete)
# ---------------------------------------------------------------------------
manager_bp.add_url_rule("/discounts", view_func=list_discounts_handler, methods=["GET"])
manager_bp.add_url_rule("/discounts", view_func=create_discount_handler, methods=["POST"])
manager_bp.add_url_rule(
    "/discounts/<int:discount_id>", view_func=get_discount_handler, methods=["GET"]
)
manager_bp.add_url_rule(
    "/discounts/<int:discount_id>", view_func=update_discount_handler, methods=["PATCH"]
)

# ---------------------------------------------------------------------------
# Shared Auth, Cafe (read-only), Staff (read-only), Menu & Order Routes
# ---------------------------------------------------------------------------
register_shared_routes(
    manager_bp,
    include_register=False,
    include_cafe_patch=False,
    users_prefix="/staff",
    allow_user_write=False,
    login_view_func=manager_login_handler,
)
