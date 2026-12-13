from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.cafe import Cafe
from app.models.discount import Discount
from app.models.food_court import FoodCourtOrder
from app.models.order import Order, OrderItem, OrderItemAddon
from app.services.pricing_service import ComputedOrderQuote, calculate_order_quote
from app.utils.error_handlers import ConflictError, NotFoundError

ALLOWED_STATUS_TRANSITIONS = {
    "pending": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"served", "cancelled"},
    "served": set(),
    "cancelled": set(),
}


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


def build_order_from_quote(
    cafe: Cafe,
    quote: ComputedOrderQuote,
    *,
    table_no: str | None = None,
    customer_name: str | None = None,
    customer_phone: str | None = None,
    payment_method: str | None = None,
    fc_order_id: int | None = None,
) -> Order:
    """Create an Order + OrderItems + OrderItemAddons + atomic discount usage increment."""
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

    order = Order(
        cafe_id=cafe.cafe_id,
        fc_order_id=fc_order_id,
        table_no=table_no,
        customer_name=customer_name,
        customer_phone=customer_phone,
        status="pending",
        subtotal=quote.subtotal,
        discount_amount=quote.discount_amount,
        discount_code=quote.discount.code if quote.discount else None,
        tax=quote.tax,
        total=quote.total,
        payment_status="pending",
        payment_method=payment_method,
    )
    db.session.add(order)
    db.session.flush()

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
    quote = calculate_order_quote(
        cafe=cafe,
        items_payload=payload["items"],
        discount_code=payload.get("discount_code"),
    )

    order = build_order_from_quote(
        cafe=cafe,
        quote=quote,
        table_no=payload.get("table_no"),
        customer_name=payload.get("customer_name"),
        customer_phone=payload.get("customer_phone"),
        payment_method=payload.get("payment_method"),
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

    order.status = new_status
    sync_food_court_order_status(order.fc_order_id)
    db.session.commit()
    return order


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
    sync_food_court_order_status(order.fc_order_id)
    db.session.commit()
    return order
