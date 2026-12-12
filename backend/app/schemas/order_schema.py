from marshmallow import Schema, fields, pre_load, validate


VALID_ORDER_STATUSES = ("pending", "preparing", "ready", "served", "cancelled")
VALID_PAYMENT_STATUSES = ("pending", "paid", "failed")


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

    @pre_load
    def normalize_code(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("discount_code"), str):
            updated = dict(data)
            code = updated["discount_code"].strip().upper()
            updated["discount_code"] = code or None
            return updated
        return data


class CustomerOrderCreateSchema(OrderQuoteSchema):
    cafe_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    table_no = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    customer_name = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=150))
    customer_phone = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))
    payment_method = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))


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
