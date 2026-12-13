from marshmallow import Schema, fields, validate


class PaymentCreateOrderSchema(Schema):
    order_id = fields.Integer(required=True, validate=validate.Range(min=1))


class PaymentVerifySchema(Schema):
    order_id = fields.Integer(required=True, validate=validate.Range(min=1))
    razorpay_order_id = fields.String(required=True, validate=validate.Length(min=1, max=100))
    razorpay_payment_id = fields.String(required=True, validate=validate.Length(min=1, max=100))
    razorpay_signature = fields.String(required=True, validate=validate.Length(min=1, max=256))


class PaymentFailedSchema(Schema):
    order_id = fields.Integer(required=True, validate=validate.Range(min=1))
    razorpay_order_id = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=100)
    )
    reason = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
