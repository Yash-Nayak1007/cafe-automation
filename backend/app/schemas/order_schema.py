from marshmallow import Schema, fields, pre_load, validate


VALID_ORDER_STATUSES = ("pending", "preparing", "ready", "served", "cancelled")
VALID_PAYMENT_STATUSES = ("pending", "paid", "failed", "refunded")


class OrderItemInputSchema(Schema):
    item_id = fields.Integer(required=True, validate=validate.Range(min=1))
    variant_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    addon_ids = fields.List(
        fields.Integer(validate=validate.Range(min=1)), load_default=list
    )
    quantity = fields.Integer(load_default=1, validate=validate.Range(min=1, max=100))
    notes = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))


class OrderQuoteSchema(Schema):
    items = fields.List(
        fields.Nested(OrderItemInputSchema),
        required=True,
        validate=validate.Length(min=1),
    )
    discount_code = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    payment_mode = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("online", "counter"))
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


class CustomerOrderCreateSchema(OrderQuoteSchema):
    cafe_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    table_no = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    customer_name = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=150))
    customer_phone = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))
    payment_method = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    payment_mode = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("online", "counter"))
    )

    @pre_load
    def normalize_customer_fields(self, data, **kwargs):
        if not isinstance(data, dict):
            return data
        updated = dict(data)
        if isinstance(updated.get("table_no"), str):
            updated["table_no"] = updated["table_no"].strip() or None
        if isinstance(updated.get("payment_mode"), str):
            updated["payment_mode"] = updated["payment_mode"].strip().lower() or None
        return updated


class AdminOrderUpdateSchema(Schema):
    table_no = fields.String(allow_none=True, validate=validate.Length(max=50))
    customer_name = fields.String(allow_none=True, validate=validate.Length(max=150))
    customer_phone = fields.String(allow_none=True, validate=validate.Length(max=30))
    payment_method = fields.String(allow_none=True, validate=validate.Length(max=50))


class OrderStatusUpdateSchema(Schema):
    status = fields.String(required=True, validate=validate.OneOf(VALID_ORDER_STATUSES))


class OrderPaymentUpdateSchema(Schema):
    payment_status = fields.String(required=True, validate=validate.OneOf(VALID_PAYMENT_STATUSES))
    payment_method = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))


class StallPickupVerifySchema(Schema):
    token_label = fields.String(required=True, validate=validate.Length(min=1, max=24))
    pickup_code = fields.String(required=True, validate=validate.Length(min=4, max=4))

    @pre_load
    def normalize_inputs(self, data, **kwargs):
        if not isinstance(data, dict):
            return data
        updated = dict(data)
        if isinstance(updated.get("token_label"), str):
            updated["token_label"] = updated["token_label"].strip().upper()
        if updated.get("pickup_code") is not None:
            updated["pickup_code"] = str(updated["pickup_code"]).strip()
        return updated
