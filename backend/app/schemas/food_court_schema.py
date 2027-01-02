from collections import defaultdict

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema

from app.schemas.order_schema import OrderItemInputSchema, VALID_PAYMENT_STATUSES


class FoodCourtUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=150))
    slug = fields.String(validate=validate.Length(min=1, max=150))
    address = fields.String(allow_none=True)
    logo_url = fields.String(allow_none=True, validate=validate.Length(max=500))
    contact_phone = fields.String(allow_none=True, validate=validate.Length(max=30))
    contact_email = fields.Email(allow_none=True, validate=validate.Length(max=255))
    is_active = fields.Boolean()


class FoodCourtStallAssignSchema(Schema):
    cafe_id = fields.Integer(required=True, validate=validate.Range(min=1))
    cuisine = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=120))
    logo_url = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
    is_open = fields.Boolean(load_default=True)
    token_prefix = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=8))


class FoodCourtStallUpdateSchema(Schema):
    cuisine = fields.String(allow_none=True, validate=validate.Length(max=120))
    logo_url = fields.String(allow_none=True, validate=validate.Length(max=500))
    is_open = fields.Boolean()
    token_prefix = fields.String(allow_none=True, validate=validate.Length(min=1, max=8))


class FoodCourtStallItemsSchema(Schema):
    cafe_id = fields.Integer(required=True, validate=validate.Range(min=1))
    discount_code = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=50)
    )
    payment_mode = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("online", "counter"))
    )
    items = fields.List(
        fields.Nested(OrderItemInputSchema),
        required=True,
        validate=validate.Length(min=1),
    )

    @pre_load
    def normalize_code(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if isinstance(updated.get("discount_code"), str):
                code = updated["discount_code"].strip().upper()
                updated["discount_code"] = code or None
            if isinstance(updated.get("payment_mode"), str):
                updated["payment_mode"] = updated["payment_mode"].strip().lower() or None
            return updated
        return data


def _normalize_stalls_payload(data):
    """Support both grouped `stalls: [{cafe_id, items, discount_code}]` and flat `items: [{cafe_id, ...}]`."""
    if not isinstance(data, dict):
        return data
    updated = dict(data)
    if "stalls" not in updated and isinstance(updated.get("items"), list):
        discount_codes = updated.pop("discount_codes", None) or {}
        grouped = defaultdict(list)
        for raw_item in updated.pop("items"):
            if not isinstance(raw_item, dict) or raw_item.get("cafe_id") is None:
                continue
            item_copy = dict(raw_item)
            cid = item_copy.pop("cafe_id")
            grouped[cid].append(item_copy)
        stalls = []
        for cid, stall_items in grouped.items():
            code = discount_codes.get(str(cid)) or discount_codes.get(cid)
            stalls.append({"cafe_id": cid, "discount_code": code, "items": stall_items})
        updated["stalls"] = stalls
    return updated


class FoodCourtQuoteSchema(Schema):
    stalls = fields.List(
        fields.Nested(FoodCourtStallItemsSchema),
        required=True,
        validate=validate.Length(min=1),
    )
    payment_mode = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("online", "counter"))
    )

    @pre_load
    def normalize_stalls(self, data, **kwargs):
        return _normalize_stalls_payload(data)

    @validates_schema
    def check_unique_stalls(self, data, **kwargs):
        cafe_ids = [s["cafe_id"] for s in data.get("stalls", [])]
        if len(cafe_ids) != len(set(cafe_ids)):
            raise ValidationError({"stalls": ["Duplicate cafe_id entries in stalls list"]})


class FoodCourtOrderCreateSchema(FoodCourtQuoteSchema):
    table_no = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    customer_name = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=150)
    )
    customer_phone = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=30)
    )
    payment_method = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=50)
    )
    payment_mode = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("online", "counter"))
    )


class FoodCourtOrderCancelSchema(Schema):
    order_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    cafe_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))


class FoodCourtPaymentCreateSchema(Schema):
    fc_order_id = fields.Integer(required=True, validate=validate.Range(min=1))


class FoodCourtPaymentVerifySchema(Schema):
    fc_order_id = fields.Integer(required=True, validate=validate.Range(min=1))
    razorpay_order_id = fields.String(required=True, validate=validate.Length(min=1, max=100))
    razorpay_payment_id = fields.String(required=True, validate=validate.Length(min=1, max=100))
    razorpay_signature = fields.String(required=True, validate=validate.Length(min=1, max=256))


class FoodCourtPaymentFailedSchema(Schema):
    fc_order_id = fields.Integer(required=True, validate=validate.Range(min=1))
    razorpay_order_id = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=100)
    )
    reason = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))


class FoodCourtOrderPaymentUpdateSchema(Schema):
    payment_status = fields.String(required=True, validate=validate.OneOf(VALID_PAYMENT_STATUSES))
    payment_method = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=50)
    )
    payment_mode = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("online", "counter"))
    )

