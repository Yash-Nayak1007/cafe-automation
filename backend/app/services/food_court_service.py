import csv
import io
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import or_
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.addon import AddonGroup
from app.models.cafe import Cafe
from app.models.category import Category
from app.models.food_court import FoodCourt, FoodCourtOrder
from app.models.menu_item import MenuItem
from app.models.order import Order, OrderItem
from app.services.notification_service import cleanup_order_push_subscriptions
from app.services.order_service import build_order_from_quote, sync_food_court_order_status
from app.services.payment_service import PaymentService
from app.services.pricing_service import calculate_order_quote, ensure_cafe_orderable
from app.utils.error_handlers import BadRequestError, ConflictError, NotFoundError
from app.utils.helpers import quantize_money


def get_active_food_court(food_court_id: int) -> FoodCourt:
    fc = FoodCourt.query.filter_by(food_court_id=food_court_id, is_active=True).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    return fc


def get_food_court_order(food_court_id: int, fc_order_id: int) -> FoodCourtOrder:
    fc_order = (
        FoodCourtOrder.query.options(
            joinedload(FoodCourtOrder.sub_orders)
            .joinedload(Order.items)
            .joinedload(OrderItem.addons),
            joinedload(FoodCourtOrder.sub_orders).joinedload(Order.cafe),
            joinedload(FoodCourtOrder.food_court),
        )
        .filter_by(food_court_id=food_court_id, fc_order_id=fc_order_id)
        .first()
    )
    if fc_order is None:
        raise NotFoundError("Food court order not found")
    return fc_order


def get_food_court_stalls(food_court_id: int, include_closed: bool = True) -> list[Cafe]:
    query = Cafe.query.filter(
        Cafe.food_court_id == food_court_id,
        Cafe.is_active.is_(True),
        Cafe.status.in_(("active", "suspended")),
        Cafe.block_customer_orders.is_(False),
    )
    if not include_closed:
        query = query.filter(Cafe.is_open.is_(True))
    return query.order_by(Cafe.cafe_id.asc()).all()


def get_food_court_menu_data(
    food_court: FoodCourt,
    *,
    cafe_id: int | None = None,
    is_veg: bool | None = None,
    available_only: bool | None = None,
    search: str | None = None,
) -> dict:
    stalls = get_food_court_stalls(food_court.food_court_id, include_closed=True)
    if cafe_id is not None:
        stalls = [s for s in stalls if s.cafe_id == cafe_id]

    stall_menus = []
    for stall in stalls:
        categories = (
            Category.query.filter_by(cafe_id=stall.cafe_id, is_active=True)
            .order_by(Category.display_order.asc(), Category.category_id.asc())
            .all()
        )
        active_cat_ids = [c.category_id for c in categories]
        items_by_cat: dict[int, list[dict]] = {cid: [] for cid in active_cat_ids}

        if active_cat_ids:
            item_query = (
                MenuItem.query.options(
                    joinedload(MenuItem.category),
                    joinedload(MenuItem.variants),
                    joinedload(MenuItem.addon_groups).joinedload(AddonGroup.addons),
                )
                .filter(
                    MenuItem.cafe_id == stall.cafe_id,
                    MenuItem.is_deleted.is_(False),
                    MenuItem.category_id.in_(active_cat_ids),
                )
            )
            if is_veg is not None:
                item_query = item_query.filter(MenuItem.is_veg.is_(is_veg))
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
                items_by_cat[item.category_id].append(item_dict)

        cat_list = []
        for cat in categories:
            cat_items = items_by_cat.get(cat.category_id, [])
            if (search or is_veg is not None or available_only) and not cat_items:
                continue
            c_dict = cat.to_dict()
            c_dict["items"] = cat_items
            cat_list.append(c_dict)

        stall_menus.append(
            {
                "cafe_id": stall.cafe_id,
                "outlet_type": stall.outlet_type or "stall",
                "token_prefix": stall.token_prefix or "A",
                "name": stall.name,
                "slug": stall.slug,
                "cuisine": stall.cuisine,
                "logo_url": stall.logo_url,
                "is_open": stall.is_open,
                "currency": stall.currency,
                "tax_percent": float(stall.tax_percent) if stall.tax_percent is not None else 0.0,
                "online_incentive_type": stall.online_incentive_type or "none",
                "online_incentive_value": float(stall.online_incentive_value)
                if stall.online_incentive_value is not None
                else 0.0,
                "online_incentive_cap": float(stall.online_incentive_cap)
                if stall.online_incentive_cap is not None
                else None,
                "categories": cat_list,
            }
        )

    return {
        "food_court": food_court.to_dict(include_stalls=True),
        "stalls": stall_menus,
    }


def _resolve_and_quote_stalls(
    food_court: FoodCourt, stalls_payload: list[dict], payment_mode: str | None = None
) -> list[tuple[Cafe, object]]:
    """Validate stall membership + open state and compute per-stall quote via pricing_service."""
    results = []
    for entry in stalls_payload:
        cafe_id = entry["cafe_id"]
        cafe = Cafe.query.filter_by(
            cafe_id=cafe_id, food_court_id=food_court.food_court_id
        ).first()
        ensure_cafe_orderable(cafe)
        if not cafe.is_open:
            raise BadRequestError(f"Stall '{cafe.name}' is currently closed")

        quote = calculate_order_quote(
            cafe=cafe,
            items_payload=entry["items"],
            discount_code=entry.get("discount_code"),
            payment_mode=payment_mode,
        )
        results.append((cafe, quote))
    return results


def calculate_food_court_quote(
    food_court: FoodCourt, stalls_payload: list[dict], payment_mode: str | None = None
) -> dict:
    computed = _resolve_and_quote_stalls(food_court, stalls_payload, payment_mode=payment_mode)
    subtotal = Decimal("0.00")
    discount_amount = Decimal("0.00")
    online_discount_amount = Decimal("0.00")
    online_total = Decimal("0.00")
    counter_total = Decimal("0.00")
    tax = Decimal("0.00")
    total = Decimal("0.00")
    currency = "INR"
    stall_quotes = []

    for cafe, quote in computed:
        currency = cafe.currency or currency
        subtotal = quantize_money(subtotal + quote.subtotal)
        discount_amount = quantize_money(discount_amount + quote.discount_amount)
        online_discount_amount = quantize_money(
            online_discount_amount + quote.online_discount_amount
        )
        online_total = quantize_money(online_total + quote.online_total)
        counter_total = quantize_money(counter_total + quote.counter_total)
        tax = quantize_money(tax + quote.tax)
        total = quantize_money(total + quote.total)
        q_dict = quote.to_dict()
        q_dict["cafe_name"] = cafe.name
        q_dict["cuisine"] = cafe.cuisine
        stall_quotes.append(q_dict)

    online_savings = quantize_money(max(Decimal("0.00"), counter_total - online_total))
    return {
        "food_court_id": food_court.food_court_id,
        "currency": currency,
        "subtotal": float(subtotal),
        "discount_amount": float(discount_amount),
        "online_discount_amount": float(online_discount_amount),
        "tax": float(tax),
        "total": float(total),
        "online_total": float(online_total),
        "counter_total": float(counter_total),
        "online_savings": float(online_savings),
        "stalls": stall_quotes,
    }


def place_food_court_order(food_court: FoodCourt, payload: dict) -> FoodCourtOrder:
    req_mode = payload.get("payment_mode")
    if req_mode not in ("online", "counter"):
        req_mode = "online" if payload.get("payment_method") == "razorpay" else "counter"

    computed = _resolve_and_quote_stalls(food_court, payload["stalls"], payment_mode=req_mode)

    subtotal = sum((q.subtotal for _, q in computed), Decimal("0.00"))
    discount_amount = sum((q.discount_amount for _, q in computed), Decimal("0.00"))
    tax = sum((q.tax for _, q in computed), Decimal("0.00"))
    total = sum((q.total for _, q in computed), Decimal("0.00"))

    fc_order = FoodCourtOrder(
        food_court_id=food_court.food_court_id,
        table_no=payload.get("table_no"),
        customer_name=payload.get("customer_name"),
        customer_phone=payload.get("customer_phone"),
        subtotal=quantize_money(subtotal),
        discount_amount=quantize_money(discount_amount),
        tax=quantize_money(tax),
        total=quantize_money(total),
        payment_status="pending",
        payment_method=payload.get("payment_method"),
        status="pending",
    )
    db.session.add(fc_order)
    db.session.flush()

    for cafe, quote in computed:
        build_order_from_quote(
            cafe=cafe,
            quote=quote,
            table_no=payload.get("table_no"),
            customer_name=payload.get("customer_name"),
            customer_phone=payload.get("customer_phone"),
            payment_method=payload.get("payment_method"),
            payment_mode=req_mode,
            fc_order_id=fc_order.fc_order_id,
        )

    db.session.commit()
    return get_food_court_order(food_court.food_court_id, fc_order.fc_order_id)


def _recalculate_fc_order_totals(fc_order: FoodCourtOrder) -> None:
    sub_orders = Order.query.filter_by(fc_order_id=fc_order.fc_order_id).all()
    active = [o for o in sub_orders if o.status != "cancelled"]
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


def cancel_food_court_sub_orders(
    fc_order: FoodCourtOrder,
    *,
    order_id: int | None = None,
    cafe_id: int | None = None,
) -> FoodCourtOrder:
    sub_orders = list(fc_order.sub_orders)
    if order_id is not None:
        targets = [o for o in sub_orders if o.order_id == order_id]
        if not targets:
            raise NotFoundError("Stall sub-order not found in this food court order")
    elif cafe_id is not None:
        targets = [o for o in sub_orders if o.cafe_id == cafe_id]
        if not targets:
            raise NotFoundError("No sub-order found for this stall")
    else:
        targets = [o for o in sub_orders if o.status == "pending"]
        if not targets:
            raise ConflictError(
                "Customers can only cancel stall orders while status is 'pending'"
            )

    for target in targets:
        if target.status != "pending":
            raise ConflictError(
                "Customers can only cancel orders while status is 'pending'"
            )
        target.status = "cancelled"
        cleanup_order_push_subscriptions(target.order_id)

    _recalculate_fc_order_totals(fc_order)
    if fc_order.payment_status != "paid":
        fc_order.razorpay_order_id = None
        for sub in fc_order.sub_orders:
            if sub.status != "cancelled":
                sub.razorpay_order_id = None
    db.session.commit()
    return get_food_court_order(fc_order.food_court_id, fc_order.fc_order_id)


def create_food_court_gateway_order(food_court: FoodCourt, fc_order: FoodCourtOrder) -> dict:
    if fc_order.status == "cancelled":
        raise ConflictError("Cannot initiate payment for a cancelled order")
    if fc_order.payment_status == "paid":
        raise ConflictError("Order is already paid")

    currency = "INR"
    active_sub = next((s for s in fc_order.sub_orders if s.status != "cancelled" and s.cafe), None)
    if active_sub and active_sub.cafe:
        currency = (active_sub.cafe.currency or "INR").upper()
    elif fc_order.sub_orders and fc_order.sub_orders[0].cafe:
        currency = (fc_order.sub_orders[0].cafe.currency or "INR").upper()

    key_id, rzp_order_id, amount_subunits, currency, gateway_payload = (
        PaymentService.create_remote_or_mock_order(
            amount_decimal=fc_order.total,
            currency=currency,
            receipt=f"fc_{food_court.food_court_id}_order_{fc_order.fc_order_id}",
            notes={
                "food_court_id": str(food_court.food_court_id),
                "fc_order_id": str(fc_order.fc_order_id),
            },
            mock_order_id=f"order_fc_mock_{fc_order.fc_order_id}_{uuid.uuid4().hex[:10]}",
        )
    )

    fc_order.razorpay_order_id = rzp_order_id
    if fc_order.payment_status == "failed":
        fc_order.payment_status = "pending"
    if not fc_order.payment_method:
        fc_order.payment_method = "razorpay"
    for sub in fc_order.sub_orders:
        if sub.status != "cancelled":
            sub.razorpay_order_id = rzp_order_id
            if sub.payment_status == "failed":
                sub.payment_status = "pending"
            if not sub.payment_method:
                sub.payment_method = "razorpay"
    db.session.commit()

    return {
        "fc_order_id": fc_order.fc_order_id,
        "food_court_id": fc_order.food_court_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_key_id": key_id,
        "amount": amount_subunits,
        "currency": currency,
        "gateway_order": gateway_payload,
    }


def verify_food_court_payment(
    fc_order: FoodCourtOrder,
    *,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> FoodCourtOrder:
    if fc_order.status == "cancelled":
        raise ConflictError("Cannot verify payment for a cancelled order")

    _, key_secret, _ = PaymentService._get_credentials()
    if not fc_order.razorpay_order_id or fc_order.razorpay_order_id != razorpay_order_id:
        raise BadRequestError("razorpay_order_id does not match the order's gateway order")

    if fc_order.payment_status == "paid":
        if fc_order.razorpay_payment_id == razorpay_payment_id:
            return get_food_court_order(fc_order.food_court_id, fc_order.fc_order_id)
        raise ConflictError("Order is already paid")

    if not PaymentService.is_valid_signature(
        razorpay_order_id, razorpay_payment_id, razorpay_signature, key_secret
    ):
        fc_order.payment_status = "failed"
        for sub in fc_order.sub_orders:
            if sub.status != "cancelled":
                sub.payment_status = "failed"
        db.session.commit()
        raise BadRequestError("Invalid Razorpay payment signature")

    fc_order.razorpay_order_id = razorpay_order_id
    fc_order.razorpay_payment_id = razorpay_payment_id
    fc_order.payment_status = "paid"
    fc_order.payment_method = "razorpay"

    for sub in fc_order.sub_orders:
        if sub.status != "cancelled":
            sub.razorpay_order_id = razorpay_order_id
            sub.razorpay_payment_id = razorpay_payment_id
            sub.payment_status = "paid"
            sub.payment_method = "razorpay"
            sub.payment_mode = "online"

    db.session.commit()
    return get_food_court_order(fc_order.food_court_id, fc_order.fc_order_id)


def mark_food_court_payment_failed(
    fc_order: FoodCourtOrder, *, razorpay_order_id: str | None = None
) -> FoodCourtOrder:
    if fc_order.status == "cancelled":
        raise ConflictError("Cannot update payment for a cancelled order")
    if fc_order.payment_status == "paid":
        return get_food_court_order(fc_order.food_court_id, fc_order.fc_order_id)
    if (
        razorpay_order_id
        and fc_order.razorpay_order_id
        and fc_order.razorpay_order_id != razorpay_order_id
    ):
        raise BadRequestError("razorpay_order_id does not match the order's gateway order")

    fc_order.payment_status = "failed"
    if not fc_order.payment_method:
        fc_order.payment_method = "razorpay"
    for sub in fc_order.sub_orders:
        if sub.status != "cancelled" and sub.payment_status != "paid":
            sub.payment_status = "failed"
            if not sub.payment_method:
                sub.payment_method = "razorpay"

    db.session.commit()
    return get_food_court_order(fc_order.food_court_id, fc_order.fc_order_id)


def _parse_iso_date(date_str: str | None, end_of_day: bool = False) -> datetime | None:
    if not date_str:
        return None
    cleaned = date_str.strip()
    try:
        if len(cleaned) == 10:
            dt = datetime.strptime(cleaned, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            if end_of_day:
                dt = dt.replace(hour=23, minute=59, second=59, microsecond=999999)
            return dt
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError as exc:
        raise BadRequestError(f"Invalid date format '{date_str}'. Use YYYY-MM-DD.") from exc


def build_food_court_reports(
    food_court_id: int,
    *,
    date_from: str | None = None,
    date_to: str | None = None,
    days: int = 30,
) -> dict:
    stalls = Cafe.query.filter(
        Cafe.food_court_id == food_court_id,
        Cafe.status != "deleted",
    ).order_by(Cafe.cafe_id.asc()).all()
    stall_ids = [s.cafe_id for s in stalls]
    stall_map = {s.cafe_id: s for s in stalls}

    start_dt = _parse_iso_date(date_from, end_of_day=False)
    end_dt = _parse_iso_date(date_to, end_of_day=True)
    if start_dt is None and end_dt is None:
        start_dt = datetime.now(timezone.utc) - timedelta(days=days)

    orders = []
    if stall_ids:
        query = Order.query.filter(Order.cafe_id.in_(stall_ids))
        if start_dt is not None:
            query = query.filter(Order.created_at >= start_dt)
        if end_dt is not None:
            query = query.filter(Order.created_at <= end_dt)
        orders = query.order_by(Order.created_at.asc()).all()

    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)

    stall_stats = {
        s.cafe_id: {
            "cafe_id": s.cafe_id,
            "name": s.name,
            "cuisine": s.cuisine,
            "is_open": s.is_open,
            "total_orders": 0,
            "active_orders": 0,
            "cancelled_orders": 0,
            "revenue": Decimal("0.00"),
            "paid_revenue": Decimal("0.00"),
            "tax_collected": Decimal("0.00"),
            "today_orders": 0,
            "today_revenue": Decimal("0.00"),
        }
        for s in stalls
    }

    hourly_counts = {h: {"hour": h, "label": f"{h:02d}:00", "orders": 0, "revenue": Decimal("0.00")} for h in range(24)}
    daily_trend = {}
    unique_customers = set()
    unique_tables = set()
    fc_order_ids = set()

    total_revenue = Decimal("0.00")
    paid_revenue = Decimal("0.00")
    today_revenue = Decimal("0.00")
    today_orders = 0
    non_cancelled_orders = 0
    cancelled_orders = 0

    for order in orders:
        st = stall_stats.get(order.cafe_id)
        if st is None:
            continue
        st["total_orders"] += 1
        dt = order.created_at
        if dt is not None:
            aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        else:
            aware = None

        is_today = aware is not None and aware >= today_start
        if is_today:
            st["today_orders"] += 1
            today_orders += 1

        if order.fc_order_id:
            fc_order_ids.add(order.fc_order_id)

        if order.status in ("pending", "preparing", "ready"):
            st["active_orders"] += 1

        if order.status == "cancelled":
            st["cancelled_orders"] += 1
            cancelled_orders += 1
            continue

        non_cancelled_orders += 1
        amt = Decimal(str(order.total or 0))
        tax_amt = Decimal(str(order.tax or 0))
        st["revenue"] += amt
        st["tax_collected"] += tax_amt
        total_revenue += amt

        if order.payment_status == "paid":
            st["paid_revenue"] += amt
            paid_revenue += amt

        if is_today:
            st["today_revenue"] += amt
            today_revenue += amt

        if order.customer_phone:
            unique_customers.add(("phone", order.customer_phone.strip()))
        elif order.customer_name:
            unique_customers.add(("name", order.customer_name.strip().lower()))
        if order.table_no:
            unique_tables.add(order.table_no.strip())

        if aware is not None:
            hr = aware.hour
            hourly_counts[hr]["orders"] += 1
            hourly_counts[hr]["revenue"] += amt
            day_key = aware.date().isoformat()
            if day_key not in daily_trend:
                daily_trend[day_key] = {"date": day_key, "orders": 0, "revenue": Decimal("0.00")}
            daily_trend[day_key]["orders"] += 1
            daily_trend[day_key]["revenue"] += amt

    stalls_report = []
    for entry in stall_stats.values():
        non_canc = entry["total_orders"] - entry["cancelled_orders"]
        stalls_report.append(
            {
                "cafe_id": entry["cafe_id"],
                "name": entry["name"],
                "cuisine": entry["cuisine"],
                "is_open": entry["is_open"],
                "total_orders": entry["total_orders"],
                "active_orders": entry["active_orders"],
                "cancelled_orders": entry["cancelled_orders"],
                "revenue": float(quantize_money(entry["revenue"])),
                "paid_revenue": float(quantize_money(entry["paid_revenue"])),
                "tax_collected": float(quantize_money(entry["tax_collected"])),
                "avg_order_value": float(
                    quantize_money(entry["revenue"] / non_canc) if non_canc > 0 else 0
                ),
                "today_orders": entry["today_orders"],
                "today_revenue": float(quantize_money(entry["today_revenue"])),
            }
        )

    peak_hours = [
        {
            "hour": h["hour"],
            "label": h["label"],
            "orders": h["orders"],
            "revenue": float(quantize_money(h["revenue"])),
        }
        for h in hourly_counts.values()
    ]
    sorted_daily = [
        {
            "date": d["date"],
            "orders": d["orders"],
            "revenue": float(quantize_money(d["revenue"])),
        }
        for d in sorted(daily_trend.values(), key=lambda x: x["date"])
    ]

    return {
        "food_court_id": food_court_id,
        "range": {
            "date_from": start_dt.isoformat() if start_dt else None,
            "date_to": end_dt.isoformat() if end_dt else None,
        },
        "summary": {
            "total_stalls": len(stalls),
            "total_orders": len(orders),
            "non_cancelled_orders": non_cancelled_orders,
            "cancelled_orders": cancelled_orders,
            "combined_fc_orders": len(fc_order_ids),
            "total_revenue": float(quantize_money(total_revenue)),
            "paid_revenue": float(quantize_money(paid_revenue)),
            "today_orders": today_orders,
            "today_revenue": float(quantize_money(today_revenue)),
            "avg_order_value": float(
                quantize_money(total_revenue / non_cancelled_orders)
                if non_cancelled_orders > 0
                else 0
            ),
            "unique_customers": len(unique_customers),
            "active_tables_served": len(unique_tables),
        },
        "stalls": stalls_report,
        "peak_hours": peak_hours,
        "daily_trend": sorted_daily,
    }


def reports_to_csv(report: dict) -> str:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Stall ID",
            "Stall Name",
            "Cuisine",
            "Total Orders",
            "Active Orders",
            "Cancelled Orders",
            "Revenue",
            "Paid Revenue",
            "Tax Collected",
            "Avg Order Value",
            "Today Orders",
            "Today Revenue",
        ]
    )
    for row in report.get("stalls", []):
        writer.writerow(
            [
                row["cafe_id"],
                row["name"],
                row["cuisine"] or "",
                row["total_orders"],
                row["active_orders"],
                row["cancelled_orders"],
                row["revenue"],
                row["paid_revenue"],
                row["tax_collected"],
                row["avg_order_value"],
                row["today_orders"],
                row["today_revenue"],
            ]
        )
    return output.getvalue()

