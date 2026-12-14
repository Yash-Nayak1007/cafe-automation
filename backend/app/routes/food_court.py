from flask import Blueprint, Response, current_app, g, request
from sqlalchemy import or_
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.cafe import Cafe
from app.models.food_court import FoodCourt, FoodCourtOrder, FoodCourtTable
from app.models.order import Order, OrderItem
from app.routes.auth import food_court_login_handler
from app.schemas.food_court_schema import (
    FoodCourtOrderCancelSchema,
    FoodCourtOrderCreateSchema,
    FoodCourtOrderPaymentUpdateSchema,
    FoodCourtPaymentCreateSchema,
    FoodCourtPaymentFailedSchema,
    FoodCourtPaymentVerifySchema,
    FoodCourtQuoteSchema,
    FoodCourtStallAssignSchema,
    FoodCourtStallUpdateSchema,
    FoodCourtUpdateSchema,
)
from app.schemas.order_schema import VALID_ORDER_STATUSES, VALID_PAYMENT_STATUSES
from app.schemas.table_schema import (
    CafeTableBulkCreateSchema,
    CafeTableCreateSchema,
    CafeTableUpdateSchema,
)
from app.services.food_court_service import (
    _parse_iso_date,
    build_food_court_reports,
    calculate_food_court_quote,
    cancel_food_court_sub_orders,
    create_food_court_gateway_order,
    get_active_food_court,
    get_food_court_menu_data,
    get_food_court_order,
    get_food_court_stalls,
    mark_food_court_payment_failed,
    place_food_court_order,
    reports_to_csv,
    verify_food_court_payment,
)
from app.services.payment_service import PaymentService
from app.services.qr_service import build_stall_qr_url, generate_qr_png_bytes
from app.utils.decorators import role_required
from app.utils.error_handlers import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.utils.helpers import (
    get_json_body,
    parse_optional_bool,
    parse_optional_int,
    parse_pagination,
    slugify,
)

food_court_bp = Blueprint("food_court", __name__, url_prefix="/foodcourt")

fc_update_schema = FoodCourtUpdateSchema()
fc_stall_assign_schema = FoodCourtStallAssignSchema()
fc_stall_update_schema = FoodCourtStallUpdateSchema()
fc_quote_schema = FoodCourtQuoteSchema()
fc_order_create_schema = FoodCourtOrderCreateSchema()
fc_order_cancel_schema = FoodCourtOrderCancelSchema()
fc_payment_create_schema = FoodCourtPaymentCreateSchema()
fc_payment_verify_schema = FoodCourtPaymentVerifySchema()
fc_payment_failed_schema = FoodCourtPaymentFailedSchema()
fc_payment_update_schema = FoodCourtOrderPaymentUpdateSchema()
fc_table_create_schema = CafeTableCreateSchema()
fc_table_update_schema = CafeTableUpdateSchema()
fc_table_bulk_schema = CafeTableBulkCreateSchema()


def _frontend_base_url() -> str:
    return (current_app.config.get("FRONTEND_URL") or "http://localhost:5173").rstrip("/")


def _resolve_managed_food_court() -> FoodCourt:
    if g.current_role == "food_court_manager":
        if g.current_food_court is None:
            raise ForbiddenError("No food court assigned to this account")
        return g.current_food_court

    # Platform admin can manage any food court via ?food_court_id= or JSON body
    fc_id = parse_optional_int(request.args.get("food_court_id"), "food_court_id")
    if fc_id is None:
        raw = request.get_json(silent=True)
        if isinstance(raw, dict) and raw.get("food_court_id") is not None:
            try:
                fc_id = int(raw["food_court_id"])
            except (TypeError, ValueError) as exc:
                raise BadRequestError("food_court_id must be an integer") from exc
    if fc_id is None:
        first_fc = FoodCourt.query.order_by(FoodCourt.food_court_id.asc()).first()
        if first_fc is None:
            raise NotFoundError("No food court found")
        return first_fc
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    return fc


# ---------------------------------------------------------------------------
# Public Customer Endpoints (no JWT)
# ---------------------------------------------------------------------------
@food_court_bp.get("")
def list_food_courts():
    limit, offset = parse_pagination(default_limit=20, max_limit=100)
    search = request.args.get("search")

    query = FoodCourt.query.filter_by(is_active=True)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                FoodCourt.name.ilike(pattern),
                FoodCourt.slug.ilike(pattern),
                FoodCourt.address.ilike(pattern),
            )
        )

    total = query.count()
    food_courts = query.order_by(FoodCourt.food_court_id.asc()).limit(limit).offset(offset).all()
    return {
        "food_courts": [fc.to_dict(include_stalls=True) for fc in food_courts],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@food_court_bp.get("/<int:food_court_id>")
def get_food_court_details(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    data = fc.to_dict(include_stalls=True)
    table_no = (request.args.get("table") or request.args.get("table_no") or "").strip()
    if table_no:
        table_row = FoodCourtTable.query.filter_by(
            food_court_id=fc.food_court_id, table_no=table_no
        ).first()
        if table_row is not None and not table_row.is_active:
            data["table_valid"] = False
            data["table_message"] = f"Table {table_no} is currently disabled."
        else:
            data["table_valid"] = True
    return {"food_court": data}, 200


@food_court_bp.get("/<int:food_court_id>/menu")
def get_food_court_menu(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    cafe_id = parse_optional_int(
        request.args.get("cafe_id") or request.args.get("stall_id"), "cafe_id"
    )
    is_veg = parse_optional_bool(request.args.get("is_veg"), "is_veg")
    available_only = parse_optional_bool(request.args.get("available_only"), "available_only")
    search = request.args.get("search")

    return get_food_court_menu_data(
        fc,
        cafe_id=cafe_id,
        is_veg=is_veg,
        available_only=available_only,
        search=search,
    ), 200


@food_court_bp.post("/<int:food_court_id>/orders/quote")
def quote_food_court_order(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    payload = fc_quote_schema.load(get_json_body())
    quote = calculate_food_court_quote(
        fc, payload["stalls"], payment_mode=payload.get("payment_mode")
    )
    return {"quote": quote}, 200


@food_court_bp.post("/<int:food_court_id>/orders")
def create_food_court_order(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    payload = fc_order_create_schema.load(get_json_body())
    fc_order = place_food_court_order(fc, payload)
    return {"food_court_order": fc_order.to_dict(include_sub_orders=True, include_pickup_code=True)}, 201


@food_court_bp.get("/payments/razorpay/status")
def get_food_court_razorpay_status():
    return {"gateway": PaymentService.get_gateway_status()}, 200


@food_court_bp.post("/<int:food_court_id>/payments/razorpay/order")
def create_food_court_razorpay_order(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    payload = fc_payment_create_schema.load(get_json_body())
    fc_order = get_food_court_order(fc.food_court_id, payload["fc_order_id"])
    payment_data = create_food_court_gateway_order(fc, fc_order)
    return {"payment": payment_data}, 201


@food_court_bp.post("/<int:food_court_id>/payments/razorpay/verify")
def verify_food_court_razorpay_payment(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    payload = fc_payment_verify_schema.load(get_json_body())
    fc_order = get_food_court_order(fc.food_court_id, payload["fc_order_id"])
    updated = verify_food_court_payment(
        fc_order,
        razorpay_order_id=payload["razorpay_order_id"],
        razorpay_payment_id=payload["razorpay_payment_id"],
        razorpay_signature=payload["razorpay_signature"],
    )
    return {"food_court_order": updated.to_dict(include_sub_orders=True, include_pickup_code=True)}, 200


@food_court_bp.post("/<int:food_court_id>/payments/razorpay/failed")
def record_food_court_razorpay_failure(food_court_id: int):
    fc = get_active_food_court(food_court_id)
    payload = fc_payment_failed_schema.load(get_json_body())
    fc_order = get_food_court_order(fc.food_court_id, payload["fc_order_id"])
    updated = mark_food_court_payment_failed(
        fc_order, razorpay_order_id=payload.get("razorpay_order_id")
    )
    return {"food_court_order": updated.to_dict(include_sub_orders=True, include_pickup_code=True)}, 200


@food_court_bp.get("/<int:food_court_id>/orders")
def lookup_food_court_orders(food_court_id: int):
    get_active_food_court(food_court_id)
    limit, offset = parse_pagination(default_limit=20, max_limit=100)
    customer_phone = request.args.get("customer_phone") or request.args.get("phone")
    table_no = request.args.get("table_no") or request.args.get("table")

    if not customer_phone and not table_no:
        raise BadRequestError(
            "Provide 'customer_phone' or 'table_no' query parameter to look up orders"
        )

    query = FoodCourtOrder.query.filter_by(food_court_id=food_court_id)
    if customer_phone:
        query = query.filter(FoodCourtOrder.customer_phone == customer_phone.strip())
    if table_no:
        query = query.filter(FoodCourtOrder.table_no == table_no.strip())

    total = query.count()
    fc_orders = (
        query.options(
            joinedload(FoodCourtOrder.sub_orders)
            .joinedload(Order.items)
            .joinedload(OrderItem.addons),
            joinedload(FoodCourtOrder.sub_orders).joinedload(Order.cafe),
            joinedload(FoodCourtOrder.food_court),
        )
        .order_by(FoodCourtOrder.created_at.desc(), FoodCourtOrder.fc_order_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "orders": [o.to_dict(include_sub_orders=True, include_pickup_code=True) for o in fc_orders],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@food_court_bp.get("/<int:food_court_id>/orders/<int:fc_order_id>")
def get_food_court_order_details(food_court_id: int, fc_order_id: int):
    get_active_food_court(food_court_id)
    fc_order = get_food_court_order(food_court_id, fc_order_id)
    return {"food_court_order": fc_order.to_dict(include_sub_orders=True, include_pickup_code=True)}, 200


@food_court_bp.get("/<int:food_court_id>/display")
def get_food_court_now_ready_display(food_court_id: int):
    """Public TV display feed listing ready token labels per stall for a food court."""
    fc = get_active_food_court(food_court_id)
    stalls = get_food_court_stalls(fc.food_court_id, include_closed=True)
    stall_ids = [s.cafe_id for s in stalls]

    ready_orders = []
    if stall_ids:
        ready_orders = (
            Order.query.filter(
                Order.cafe_id.in_(stall_ids),
                Order.status == "ready",
            )
            .order_by(Order.ready_at.desc(), Order.order_id.desc())
            .all()
        )

    by_stall: dict[int, list[dict]] = {s.cafe_id: [] for s in stalls}
    ready_entries = []
    for ord_row in ready_orders:
        entry = {
            "order_id": ord_row.order_id,
            "cafe_id": ord_row.cafe_id,
            "token_label": ord_row.token_label or f"#{ord_row.order_id}",
            "token_no": ord_row.token_no,
            "ready_at": ord_row.ready_at.isoformat()
            if ord_row.ready_at
            else (ord_row.updated_at.isoformat() if ord_row.updated_at else None),
        }
        ready_entries.append(entry)
        by_stall.setdefault(ord_row.cafe_id, []).append(entry)

    stall_boards = [
        {
            "cafe_id": s.cafe_id,
            "name": s.name,
            "logo_url": s.logo_url,
            "token_prefix": s.token_prefix or "A",
            "is_open": s.is_open,
            "ready_tokens": by_stall.get(s.cafe_id, []),
        }
        for s in stalls
    ]
    return {
        "food_court": {
            "food_court_id": fc.food_court_id,
            "name": fc.name,
            "logo_url": fc.logo_url,
        },
        "stalls": stall_boards,
        "ready_orders": ready_entries,
    }, 200


@food_court_bp.post("/<int:food_court_id>/orders/<int:fc_order_id>/cancel")
def cancel_food_court_order(food_court_id: int, fc_order_id: int):
    get_active_food_court(food_court_id)
    fc_order = get_food_court_order(food_court_id, fc_order_id)
    raw = request.get_json(silent=True)
    payload = fc_order_cancel_schema.load(raw) if isinstance(raw, dict) else {}
    updated = cancel_food_court_sub_orders(
        fc_order,
        order_id=payload.get("order_id"),
        cafe_id=payload.get("cafe_id"),
    )
    return {"food_court_order": updated.to_dict(include_sub_orders=True, include_pickup_code=True)}, 200


@food_court_bp.post("/<int:food_court_id>/orders/<int:fc_order_id>/stalls/<int:order_id>/cancel")
def cancel_food_court_stall_order(food_court_id: int, fc_order_id: int, order_id: int):
    get_active_food_court(food_court_id)
    fc_order = get_food_court_order(food_court_id, fc_order_id)
    updated = cancel_food_court_sub_orders(fc_order, order_id=order_id)
    return {"food_court_order": updated.to_dict(include_sub_orders=True, include_pickup_code=True)}, 200


# ---------------------------------------------------------------------------
# Staff / Food Court Manager Endpoints
# ---------------------------------------------------------------------------
food_court_bp.add_url_rule(
    "/manage/login",
    view_func=food_court_login_handler,
    methods=["POST"],
)


@food_court_bp.get("/manage/profile")
@role_required("food_court_manager", "admin")
def get_managed_profile():
    fc = _resolve_managed_food_court()
    return {"food_court": fc.to_dict(include_stalls=True)}, 200


@food_court_bp.patch("/manage/profile")
@role_required("food_court_manager", "admin")
def update_managed_profile():
    fc = _resolve_managed_food_court()
    payload = fc_update_schema.load(get_json_body())

    if "slug" in payload:
        normalized_slug = slugify(payload["slug"])
        dup = FoodCourt.query.filter(
            FoodCourt.slug == normalized_slug,
            FoodCourt.food_court_id != fc.food_court_id,
        ).first()
        if dup is not None:
            raise ConflictError(f"Food court slug '{normalized_slug}' is already taken")
        fc.slug = normalized_slug

    for field in ("name", "address", "logo_url", "contact_phone", "contact_email", "is_active"):
        if field in payload:
            setattr(fc, field, payload[field])

    db.session.commit()
    return {"food_court": fc.to_dict(include_stalls=True)}, 200


@food_court_bp.get("/manage/stalls")
@role_required("food_court_manager", "admin")
def list_managed_stalls():
    fc = _resolve_managed_food_court()
    include_unassigned = parse_optional_bool(
        request.args.get("include_unassigned"), "include_unassigned"
    )
    stalls = (
        Cafe.query.filter(Cafe.food_court_id == fc.food_court_id, Cafe.status != "deleted")
        .order_by(Cafe.cafe_id.asc())
        .all()
    )
    response = {
        "food_court_id": fc.food_court_id,
        "stalls": [s.to_dict() for s in stalls],
        "total": len(stalls),
    }
    if include_unassigned:
        unassigned = (
            Cafe.query.filter(
                Cafe.food_court_id.is_(None),
                Cafe.is_active.is_(True),
                Cafe.status != "deleted",
            )
            .order_by(Cafe.name.asc())
            .all()
        )
        response["available_cafes"] = [c.to_dict() for c in unassigned]
    return response, 200


def _next_stall_token_prefix(food_court_id: int) -> str:
    existing = {
        (c.token_prefix or "").upper()
        for c in Cafe.query.filter(
            Cafe.food_court_id == food_court_id, Cafe.status != "deleted"
        ).all()
    }
    for letter in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        if letter not in existing:
            return letter
    for i in range(1, 100):
        candidate = f"S{i}"
        if candidate not in existing:
            return candidate
    return "A"


@food_court_bp.post("/manage/stalls")
@role_required("food_court_manager", "admin")
def assign_stall_to_food_court():
    fc = _resolve_managed_food_court()
    payload = fc_stall_assign_schema.load(get_json_body())
    cafe = Cafe.query.filter_by(cafe_id=payload["cafe_id"]).first()
    if cafe is None or cafe.status == "deleted":
        raise NotFoundError("Cafe not found")
    if cafe.food_court_id is not None and cafe.food_court_id != fc.food_court_id:
        raise ConflictError("Cafe is already assigned to another food court")

    cafe.food_court_id = fc.food_court_id
    cafe.outlet_type = "stall"
    if payload.get("token_prefix"):
        cafe.token_prefix = payload["token_prefix"].strip().upper()
    elif not cafe.token_prefix or cafe.token_prefix == "A":
        cafe.token_prefix = _next_stall_token_prefix(fc.food_court_id)
    if "cuisine" in payload and payload["cuisine"] is not None:
        cafe.cuisine = payload["cuisine"]
    if "logo_url" in payload and payload["logo_url"] is not None:
        cafe.logo_url = payload["logo_url"]
    if "is_open" in payload:
        cafe.is_open = payload["is_open"]

    db.session.commit()
    return {"stall": cafe.to_dict()}, 201


@food_court_bp.patch("/manage/stalls/<int:cafe_id>")
@role_required("food_court_manager", "admin")
def update_managed_stall(cafe_id: int):
    fc = _resolve_managed_food_court()
    cafe = Cafe.query.filter_by(cafe_id=cafe_id, food_court_id=fc.food_court_id).first()
    if cafe is None:
        raise NotFoundError("Stall not found in this food court")
    payload = fc_stall_update_schema.load(get_json_body())
    for field in ("cuisine", "logo_url", "is_open"):
        if field in payload:
            setattr(cafe, field, payload[field])
    if payload.get("token_prefix"):
        cafe.token_prefix = payload["token_prefix"].strip().upper()
    db.session.commit()
    return {"stall": cafe.to_dict()}, 200


@food_court_bp.delete("/manage/stalls/<int:cafe_id>")
@role_required("food_court_manager", "admin")
def unassign_stall_from_food_court(cafe_id: int):
    fc = _resolve_managed_food_court()
    cafe = Cafe.query.filter_by(cafe_id=cafe_id, food_court_id=fc.food_court_id).first()
    if cafe is None:
        raise NotFoundError("Stall not found in this food court")
    cafe.food_court_id = None
    cafe.outlet_type = "cafe"
    db.session.commit()
    return {"message": "Stall removed from food court"}, 200


@food_court_bp.get("/manage/stalls/qrs")
@role_required("food_court_manager", "admin")
def list_managed_stall_qrs():
    fc = _resolve_managed_food_court()
    frontend_url = _frontend_base_url()
    stalls = (
        Cafe.query.filter(
            Cafe.food_court_id == fc.food_court_id,
            Cafe.status != "deleted",
        )
        .order_by(Cafe.cafe_id.asc())
        .all()
    )
    items = []
    for s in stalls:
        qr_url = build_stall_qr_url(frontend_url, s.cafe_id)
        items.append(
            {
                "cafe_id": s.cafe_id,
                "name": s.name,
                "logo_url": s.logo_url,
                "cuisine": s.cuisine,
                "token_prefix": s.token_prefix or "A",
                "is_open": s.is_open,
                "qr_url": qr_url,
                "png_url": f"/foodcourt/manage/stalls/{s.cafe_id}/qr/png",
            }
        )
    return {"food_court": fc.to_dict(include_stalls=False), "stalls": items}, 200


@food_court_bp.get("/manage/stalls/<int:cafe_id>/qr")
@role_required("food_court_manager", "admin")
def get_managed_stall_qr(cafe_id: int):
    fc = _resolve_managed_food_court()
    cafe = Cafe.query.filter_by(cafe_id=cafe_id, food_court_id=fc.food_court_id).first()
    if cafe is None:
        raise NotFoundError("Stall not found in this food court")
    return {
        "stall": cafe.to_dict(),
        "qr_url": build_stall_qr_url(_frontend_base_url(), cafe.cafe_id),
        "png_url": f"/foodcourt/manage/stalls/{cafe.cafe_id}/qr/png",
    }, 200


@food_court_bp.get("/manage/stalls/<int:cafe_id>/qr/png")
@role_required("food_court_manager", "admin")
def download_managed_stall_qr_png(cafe_id: int):
    fc = _resolve_managed_food_court()
    cafe = Cafe.query.filter_by(cafe_id=cafe_id, food_court_id=fc.food_court_id).first()
    if cafe is None:
        raise NotFoundError("Stall not found in this food court")
    qr_url = build_stall_qr_url(_frontend_base_url(), cafe.cafe_id)
    png_bytes = generate_qr_png_bytes(qr_url)
    return Response(
        png_bytes,
        mimetype="image/png",
        headers={
            "Content-Disposition": f'attachment; filename="stall-{cafe.cafe_id}-qr.png"',
            "Cache-Control": "no-store",
        },
    )


@food_court_bp.get("/manage/orders")
@role_required("food_court_manager", "admin")
def list_managed_orders():
    fc = _resolve_managed_food_court()
    limit, offset = parse_pagination(default_limit=25, max_limit=100)
    cafe_id = parse_optional_int(
        request.args.get("cafe_id") or request.args.get("stall_id"), "cafe_id"
    )
    fc_order_id = parse_optional_int(request.args.get("fc_order_id"), "fc_order_id")
    status = request.args.get("status")
    payment_status = request.args.get("payment_status")
    table_no = request.args.get("table_no") or request.args.get("table")
    phone = request.args.get("customer_phone") or request.args.get("phone")
    date_from = _parse_iso_date(request.args.get("date_from"), end_of_day=False)
    date_to = _parse_iso_date(request.args.get("date_to"), end_of_day=True)

    stalls = Cafe.query.filter(
        Cafe.food_court_id == fc.food_court_id, Cafe.status != "deleted"
    ).all()
    stall_ids = [s.cafe_id for s in stalls]
    if not stall_ids:
        return {"orders": [], "total": 0, "limit": limit, "offset": offset}, 200

    query = Order.query.filter(Order.cafe_id.in_(stall_ids))
    if cafe_id is not None:
        if cafe_id not in stall_ids:
            return {"orders": [], "total": 0, "limit": limit, "offset": offset}, 200
        query = query.filter(Order.cafe_id == cafe_id)
    if fc_order_id is not None:
        query = query.filter(Order.fc_order_id == fc_order_id)
    if status:
        s_clean = status.strip().lower()
        if s_clean not in VALID_ORDER_STATUSES:
            raise BadRequestError(f"Invalid status filter '{status}'")
        query = query.filter(Order.status == s_clean)
    if payment_status:
        p_clean = payment_status.strip().lower()
        if p_clean not in VALID_PAYMENT_STATUSES:
            raise BadRequestError(f"Invalid payment_status filter '{payment_status}'")
        query = query.filter(Order.payment_status == p_clean)
    if table_no:
        query = query.filter(Order.table_no == table_no.strip())
    if phone:
        query = query.filter(Order.customer_phone == phone.strip())
    if date_from is not None:
        query = query.filter(Order.created_at >= date_from)
    if date_to is not None:
        query = query.filter(Order.created_at <= date_to)

    total = query.count()
    orders = (
        query.options(
            joinedload(Order.items).joinedload(OrderItem.addons),
            joinedload(Order.cafe),
        )
        .order_by(Order.created_at.desc(), Order.order_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    serialized = []
    for o in orders:
        d = o.to_dict(include_items=True)
        d["cafe_name"] = o.cafe.name if o.cafe else f"Stall #{o.cafe_id}"
        d["cuisine"] = o.cafe.cuisine if o.cafe else None
        serialized.append(d)

    return {
        "orders": serialized,
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@food_court_bp.get("/manage/fc-orders")
@role_required("food_court_manager", "admin")
def list_managed_fc_orders():
    fc = _resolve_managed_food_court()
    limit, offset = parse_pagination(default_limit=25, max_limit=100)
    status = request.args.get("status")
    payment_status = request.args.get("payment_status")
    table_no = request.args.get("table_no") or request.args.get("table")

    query = FoodCourtOrder.query.filter_by(food_court_id=fc.food_court_id)
    if status:
        query = query.filter(FoodCourtOrder.status == status.strip().lower())
    if payment_status:
        query = query.filter(FoodCourtOrder.payment_status == payment_status.strip().lower())
    if table_no:
        query = query.filter(FoodCourtOrder.table_no == table_no.strip())

    total = query.count()
    fc_orders = (
        query.options(
            joinedload(FoodCourtOrder.sub_orders)
            .joinedload(Order.items)
            .joinedload(OrderItem.addons),
            joinedload(FoodCourtOrder.sub_orders).joinedload(Order.cafe),
            joinedload(FoodCourtOrder.food_court),
        )
        .order_by(FoodCourtOrder.created_at.desc(), FoodCourtOrder.fc_order_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "orders": [o.to_dict(include_sub_orders=True) for o in fc_orders],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@food_court_bp.patch("/manage/fc-orders/<int:fc_order_id>/payment")
@role_required("food_court_manager", "admin")
def update_managed_fc_order_payment(fc_order_id: int):
    fc = _resolve_managed_food_court()
    payload = fc_payment_update_schema.load(get_json_body())
    fc_order = get_food_court_order(fc.food_court_id, fc_order_id)

    fc_order.payment_status = payload["payment_status"]
    if "payment_method" in payload and payload["payment_method"] is not None:
        fc_order.payment_method = payload["payment_method"]

    for sub in fc_order.sub_orders:
        if sub.status != "cancelled":
            sub.payment_status = payload["payment_status"]
            if "payment_method" in payload and payload["payment_method"] is not None:
                sub.payment_method = payload["payment_method"]

    db.session.commit()
    return {"food_court_order": get_food_court_order(fc.food_court_id, fc_order_id).to_dict()}, 200


@food_court_bp.get("/manage/reports")
@role_required("food_court_manager", "admin")
def get_managed_reports():
    fc = _resolve_managed_food_court()
    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    days = parse_optional_int(request.args.get("days"), "days") or 30
    report = build_food_court_reports(
        fc.food_court_id, date_from=date_from, date_to=date_to, days=days
    )
    if (request.args.get("format") or "").strip().lower() == "csv":
        csv_text = reports_to_csv(report)
        return Response(
            csv_text,
            status=200,
            mimetype="text/csv",
            headers={
                "Content-Disposition": f"attachment; filename=food-court-{fc.food_court_id}-report.csv"
            },
        )
    return {"report": report}, 200


@food_court_bp.get("/manage/reports/export")
@role_required("food_court_manager", "admin")
def export_managed_reports_csv():
    fc = _resolve_managed_food_court()
    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    days = parse_optional_int(request.args.get("days"), "days") or 30
    report = build_food_court_reports(
        fc.food_court_id, date_from=date_from, date_to=date_to, days=days
    )
    csv_text = reports_to_csv(report)
    return Response(
        csv_text,
        status=200,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename=food-court-{fc.food_court_id}-report.csv"
        },
    )


# ---------------------------------------------------------------------------
# Food Court Table QR CRUD
# ---------------------------------------------------------------------------
@food_court_bp.get("/manage/tables")
@role_required("food_court_manager", "admin")
def list_food_court_tables():
    fc = _resolve_managed_food_court()
    is_active_filter = parse_optional_bool(request.args.get("is_active"), "is_active")
    query = FoodCourtTable.query.filter_by(food_court_id=fc.food_court_id)
    if is_active_filter is not None:
        query = query.filter(FoodCourtTable.is_active.is_(is_active_filter))
    tables = query.order_by(FoodCourtTable.table_id.asc()).all()
    frontend_url = _frontend_base_url()
    return {
        "tables": [t.to_dict(frontend_url) for t in tables],
        "frontend_url": frontend_url,
        "total": len(tables),
    }, 200


@food_court_bp.post("/manage/tables")
@role_required("food_court_manager", "admin")
def create_food_court_table():
    fc = _resolve_managed_food_court()
    payload = fc_table_create_schema.load(get_json_body())
    existing = FoodCourtTable.query.filter_by(
        food_court_id=fc.food_court_id, table_no=payload["table_no"]
    ).first()
    if existing is not None:
        raise ConflictError(f"Table '{payload['table_no']}' already exists")

    table = FoodCourtTable(
        food_court_id=fc.food_court_id,
        table_no=payload["table_no"],
        label=payload.get("label"),
        is_active=payload.get("is_active", True),
    )
    db.session.add(table)
    db.session.commit()
    return {"table": table.to_dict(_frontend_base_url())}, 201


@food_court_bp.post("/manage/tables/bulk")
@role_required("food_court_manager", "admin")
def bulk_create_food_court_tables():
    fc = _resolve_managed_food_court()
    payload = fc_table_bulk_schema.load(get_json_body())
    start_no = payload["start_no"]
    end_no = payload["end_no"]
    prefix = payload.get("prefix") or ""

    existing_rows = FoodCourtTable.query.filter_by(food_court_id=fc.food_court_id).all()
    existing_nos = {row.table_no for row in existing_rows}

    created = []
    skipped = []
    for num in range(start_no, end_no + 1):
        table_no = f"{prefix}{num}"
        if table_no in existing_nos:
            skipped.append(table_no)
            continue
        table = FoodCourtTable(
            food_court_id=fc.food_court_id,
            table_no=table_no,
            label=f"Table {table_no}",
            is_active=True,
        )
        db.session.add(table)
        created.append(table)

    db.session.commit()
    frontend_url = _frontend_base_url()
    return {
        "tables": [t.to_dict(frontend_url) for t in created],
        "created_count": len(created),
        "skipped": skipped,
        "frontend_url": frontend_url,
    }, 201


@food_court_bp.patch("/manage/tables/<int:table_id>")
@role_required("food_court_manager", "admin")
def update_food_court_table(table_id: int):
    fc = _resolve_managed_food_court()
    payload = fc_table_update_schema.load(get_json_body())
    table = FoodCourtTable.query.filter_by(
        food_court_id=fc.food_court_id, table_id=table_id
    ).first()
    if table is None:
        raise NotFoundError("Table not found")

    if "table_no" in payload and payload["table_no"] != table.table_no:
        dup = FoodCourtTable.query.filter(
            FoodCourtTable.food_court_id == fc.food_court_id,
            FoodCourtTable.table_no == payload["table_no"],
            FoodCourtTable.table_id != table.table_id,
        ).first()
        if dup is not None:
            raise ConflictError(f"Table '{payload['table_no']}' already exists")
        table.table_no = payload["table_no"]

    for field in ("label", "is_active"):
        if field in payload:
            setattr(table, field, payload[field])

    db.session.commit()
    return {"table": table.to_dict(_frontend_base_url())}, 200


@food_court_bp.delete("/manage/tables/<int:table_id>")
@role_required("food_court_manager", "admin")
def delete_food_court_table(table_id: int):
    fc = _resolve_managed_food_court()
    table = FoodCourtTable.query.filter_by(
        food_court_id=fc.food_court_id, table_id=table_id
    ).first()
    if table is None:
        raise NotFoundError("Table not found")
    db.session.delete(table)
    db.session.commit()
    return {"message": "Table deleted"}, 200

