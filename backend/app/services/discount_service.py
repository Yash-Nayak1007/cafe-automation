from datetime import datetime, timezone
from decimal import Decimal

from app.models.discount import Discount
from app.utils.error_handlers import BadRequestError
from app.utils.helpers import quantize_money


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def validate_and_compute_discount(
    cafe_id: int,
    discount_code: str,
    subtotal: Decimal,
    now: datetime | None = None,
) -> tuple[Discount, Decimal]:
    """Validate a discount code for a cafe and compute the discount amount."""
    normalized_code = discount_code.strip().upper()
    discount = Discount.query.filter_by(cafe_id=cafe_id, code=normalized_code).first()
    if discount is None:
        raise BadRequestError(f"Discount code '{normalized_code}' is invalid")

    if not discount.is_active:
        raise BadRequestError(f"Discount code '{normalized_code}' is inactive")

    current_time = _ensure_utc(now or datetime.now(timezone.utc))
    if discount.valid_from is not None and current_time < _ensure_utc(discount.valid_from):
        raise BadRequestError(f"Discount code '{normalized_code}' is not active yet")
    if discount.valid_to is not None and current_time > _ensure_utc(discount.valid_to):
        raise BadRequestError(f"Discount code '{normalized_code}' has expired")

    if discount.usage_limit is not None and discount.used_count >= discount.usage_limit:
        raise BadRequestError(f"Discount code '{normalized_code}' usage limit reached")

    min_order = quantize_money(discount.min_order_amount or 0)
    if subtotal < min_order:
        raise BadRequestError(
            f"Minimum order amount of {min_order} required for discount '{normalized_code}'"
        )

    value = Decimal(str(discount.value))
    if discount.type == "percent":
        discount_amount = quantize_money(subtotal * value / Decimal("100"))
    else:
        discount_amount = quantize_money(value)

    if discount.max_discount is not None:
        discount_amount = min(discount_amount, quantize_money(discount.max_discount))

    discount_amount = min(discount_amount, subtotal)
    return discount, quantize_money(discount_amount)
