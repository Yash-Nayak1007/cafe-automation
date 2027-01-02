from marshmallow import Schema, fields, pre_load, validate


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


class CafePaymentGatewaySaveSchema(Schema):
    key_id = fields.String(required=True, validate=validate.Length(min=8, max=100))
    key_secret = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(min=1, max=200)
    )
    webhook_secret = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=200)
    )
    is_enabled = fields.Boolean(load_default=True)

    @pre_load
    def normalize_inputs(self, data, **kwargs):
        if not isinstance(data, dict):
            return data
        updated = dict(data)
        if isinstance(updated.get("key_id"), str):
            updated["key_id"] = updated["key_id"].strip()
        if isinstance(updated.get("key_secret"), str):
            cleaned_secret = updated["key_secret"].strip()
            updated["key_secret"] = cleaned_secret or None
        if isinstance(updated.get("webhook_secret"), str):
            updated["webhook_secret"] = updated["webhook_secret"].strip()
        return updated


class InvoicePaymentVerifySchema(Schema):
    razorpay_order_id = fields.String(required=True, validate=validate.Length(min=1, max=100))
    razorpay_payment_id = fields.String(required=True, validate=validate.Length(min=1, max=100))
    razorpay_signature = fields.String(required=True, validate=validate.Length(min=1, max=256))


class InvoicePaymentFailedSchema(Schema):
    razorpay_order_id = fields.String(
        load_default=None, allow_none=True, validate=validate.Length(max=100)
    )
    reason = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
