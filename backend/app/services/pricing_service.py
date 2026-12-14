from dataclasses import dataclass
from decimal import Decimal

from app.models.addon import Addon
from app.models.cafe import Cafe
from app.models.discount import Discount
from app.models.menu_item import MenuItem
from app.models.variant import ItemVariant
from app.services.discount_service import validate_and_compute_discount
from app.utils.error_handlers import BadRequestError, ForbiddenError, NotFoundError
from app.utils.helpers import quantize_money


def ensure_cafe_orderable(cafe: Cafe | None) -> Cafe:
    """Validate that a cafe exists and is allowed to accept customer orders."""
    if cafe is None or not cafe.is_active or cafe.status == "deleted":
        raise NotFoundError("Cafe not found")
    if cafe.status in ("pending_approval", "rejected"):
        raise NotFoundError(
            "This cafe is not active for customer ordering yet",
            details={"reason": cafe.status},
        )
    if cafe.status == "suspended" and cafe.block_customer_orders:
        raise ForbiddenError(
            "This cafe is temporarily suspended and not accepting orders right now.",
            details={"reason": "suspended"},
        )
    return cafe


def compute_online_incentive(cafe: Cafe, taxable_base: Decimal) -> Decimal:
    """Compute server-authoritative online payment incentive discount (none/percent/flat with cap)."""
    inc_type = (getattr(cafe, "online_incentive_type", None) or "none").strip().lower()
    raw_val = getattr(cafe, "online_incentive_value", None) or Decimal("0.00")
    inc_val = quantize_money(raw_val)

    if inc_type == "none" or inc_val <= Decimal("0.00") or taxable_base <= Decimal("0.00"):
        return Decimal("0.00")

    if inc_type == "percent":
        discount = quantize_money(taxable_base * inc_val / Decimal("100"))
    elif inc_type == "flat":
        discount = quantize_money(inc_val)
    else:
        return Decimal("0.00")

    raw_cap = getattr(cafe, "online_incentive_cap", None)
    if raw_cap is not None:
        cap = quantize_money(raw_cap)
        if cap >= Decimal("0.00") and discount > cap:
            discount = cap

    return quantize_money(min(taxable_base, max(Decimal("0.00"), discount)))


@dataclass
class ResolvedOrderLine:
    menu_item: MenuItem
    variant: ItemVariant | None
    addons: list[Addon]
    unit_price: Decimal
    addons_total: Decimal
    quantity: int
    notes: str | None
    line_total: Decimal


@dataclass
class ComputedOrderQuote:
    cafe: Cafe
    lines: list[ResolvedOrderLine]
    discount: Discount | None
    subtotal: Decimal
    discount_amount: Decimal
    online_discount_amount: Decimal
    potential_online_discount: Decimal
    discounted_subtotal: Decimal
    tax_percent: Decimal
    tax: Decimal
    total: Decimal
    online_total: Decimal
    counter_total: Decimal
    online_savings: Decimal
    payment_mode: str = "counter"

    def to_dict(self) -> dict:
        return {
            "cafe_id": self.cafe.cafe_id,
            "currency": self.cafe.currency,
            "items": [
                {
                    "item_id": line.menu_item.item_id,
                    "item_name": line.menu_item.name,
                    "variant_id": line.variant.variant_id if line.variant else None,
                    "variant_label": line.variant.label if line.variant else None,
                    "unit_price": float(line.unit_price),
                    "addons": [
                        {
                            "addon_id": addon.addon_id,
                            "name": addon.name,
                            "price": float(quantize_money(addon.price)),
                        }
                        for addon in line.addons
                    ],
                    "addons_total": float(line.addons_total),
                    "effective_unit_price": float(line.unit_price + line.addons_total),
                    "quantity": line.quantity,
                    "notes": line.notes,
                    "line_total": float(line.line_total),
                }
                for line in self.lines
            ],
            "subtotal": float(self.subtotal),
            "discount_code": self.discount.code if self.discount else None,
            "discount_amount": float(self.discount_amount),
            "online_discount_amount": float(self.online_discount_amount),
            "potential_online_discount": float(self.potential_online_discount),
            "discounted_subtotal": float(self.discounted_subtotal),
            "tax_percent": float(self.tax_percent),
            "tax": float(self.tax),
            "total": float(self.total),
            "online_total": float(self.online_total),
            "counter_total": float(self.counter_total),
            "online_savings": float(self.online_savings),
            "payment_mode": self.payment_mode,
            "online_incentive": {
                "type": getattr(self.cafe, "online_incentive_type", "none") or "none",
                "value": float(getattr(self.cafe, "online_incentive_value", 0) or 0),
                "cap": float(self.cafe.online_incentive_cap)
                if getattr(self.cafe, "online_incentive_cap", None) is not None
                else None,
            },
        }


def calculate_order_quote(
    cafe: Cafe,
    items_payload: list[dict],
    discount_code: str | None = None,
    payment_mode: str | None = None,
) -> ComputedOrderQuote:
    """Authoritative server-side pricing for quotes and order placement."""
    ensure_cafe_orderable(cafe)

    if not items_payload:
        raise BadRequestError("Order must include at least one item")

    resolved_lines: list[ResolvedOrderLine] = []
    subtotal = Decimal("0.00")

    for entry in items_payload:
        item_id = entry["item_id"]
        variant_id = entry.get("variant_id")
        addon_ids = entry.get("addon_ids") or []
        quantity = entry.get("quantity", 1)
        notes = entry.get("notes")

        menu_item = MenuItem.query.filter_by(
            item_id=item_id, cafe_id=cafe.cafe_id, is_deleted=False
        ).first()
        if menu_item is None:
            raise NotFoundError(f"Menu item {item_id} not found for this cafe")

        if menu_item.category is None or not menu_item.category.is_active:
            raise BadRequestError(
                f"Menu item '{menu_item.name}' is unavailable because its category is inactive"
            )

        if not menu_item.is_available:
            raise BadRequestError(f"Menu item '{menu_item.name}' is currently out of stock")

        schedule = menu_item.schedule_info()
        if not schedule["within_schedule"]:
            raise BadRequestError(
                f"Menu item '{menu_item.name}' is currently outside its availability schedule"
            )

        variant: ItemVariant | None = None
        if variant_id is not None:
            variant = ItemVariant.query.filter_by(
                variant_id=variant_id, item_id=menu_item.item_id
            ).first()
            if variant is None:
                raise BadRequestError(
                    f"Variant {variant_id} is not valid for menu item '{menu_item.name}'"
                )
            unit_price = quantize_money(variant.price)
        else:
            unit_price = quantize_money(menu_item.base_price)

        if len(addon_ids) != len(set(addon_ids)):
            raise BadRequestError(
                f"Duplicate addon IDs are not allowed for menu item '{menu_item.name}'"
            )

        attached_groups = list(menu_item.addon_groups)
        valid_addons_by_id: dict[int, Addon] = {}
        group_counts: dict[int, int] = {group.group_id: 0 for group in attached_groups}

        for group in attached_groups:
            for addon in group.addons:
                valid_addons_by_id[addon.addon_id] = addon

        selected_addons: list[Addon] = []
        for addon_id in addon_ids:
            addon = valid_addons_by_id.get(addon_id)
            if addon is None:
                raise BadRequestError(
                    f"Addon {addon_id} is not attached to menu item '{menu_item.name}'"
                )
            if not addon.is_available:
                raise BadRequestError(
                    f"Addon '{addon.name}' is currently out of stock"
                )
            selected_addons.append(addon)
            group_counts[addon.group_id] = group_counts.get(addon.group_id, 0) + 1

        for group in attached_groups:
            count = group_counts.get(group.group_id, 0)
            if count < group.min_select:
                raise BadRequestError(
                    f"Addon group '{group.name}' requires at least {group.min_select} selection(s) for '{menu_item.name}'"
                )
            if count > group.max_select:
                raise BadRequestError(
                    f"Addon group '{group.name}' allows at most {group.max_select} selection(s) for '{menu_item.name}'"
                )

        addons_total = sum(
            (quantize_money(addon.price) for addon in selected_addons),
            Decimal("0.00"),
        )
        effective_unit = unit_price + addons_total
        line_total = quantize_money(effective_unit * quantity)
        subtotal = quantize_money(subtotal + line_total)

        resolved_lines.append(
            ResolvedOrderLine(
                menu_item=menu_item,
                variant=variant,
                addons=selected_addons,
                unit_price=unit_price,
                addons_total=addons_total,
                quantity=quantity,
                notes=notes,
                line_total=line_total,
            )
        )

    discount_obj: Discount | None = None
    discount_amount = Decimal("0.00")
    if discount_code:
        discount_obj, discount_amount = validate_and_compute_discount(
            cafe.cafe_id, discount_code, subtotal
        )

    tax_percent = quantize_money(cafe.tax_percent or 0)
    base_after_promo = quantize_money(max(Decimal("0.00"), subtotal - discount_amount))
    counter_tax = quantize_money(base_after_promo * tax_percent / Decimal("100"))
    counter_total = quantize_money(base_after_promo + counter_tax)

    potential_online_discount = compute_online_incentive(cafe, base_after_promo)
    online_subtotal = quantize_money(max(Decimal("0.00"), base_after_promo - potential_online_discount))
    online_tax = quantize_money(online_subtotal * tax_percent / Decimal("100"))
    online_total = quantize_money(online_subtotal + online_tax)
    online_savings = quantize_money(max(Decimal("0.00"), counter_total - online_total))

    normalized_mode = (payment_mode or "counter").strip().lower()
    if normalized_mode == "online":
        applied_online_discount = potential_online_discount
        final_subtotal = online_subtotal
        final_tax = online_tax
        final_total = online_total
    else:
        normalized_mode = "counter"
        applied_online_discount = Decimal("0.00")
        final_subtotal = base_after_promo
        final_tax = counter_tax
        final_total = counter_total

    return ComputedOrderQuote(
        cafe=cafe,
        lines=resolved_lines,
        discount=discount_obj,
        subtotal=subtotal,
        discount_amount=discount_amount,
        online_discount_amount=applied_online_discount,
        potential_online_discount=potential_online_discount,
        discounted_subtotal=final_subtotal,
        tax_percent=tax_percent,
        tax=final_tax,
        total=final_total,
        online_total=online_total,
        counter_total=counter_total,
        online_savings=online_savings,
        payment_mode=normalized_mode,
    )
