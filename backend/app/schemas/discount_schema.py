from decimal import Decimal

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema


VALID_DISCOUNT_TYPES = ("percent", "flat")


class DiscountCreateSchema(Schema):
    code = fields.String(required=True, validate=validate.Length(min=1, max=50))
    type = fields.String(required=True, validate=validate.OneOf(VALID_DISCOUNT_TYPES))
    value = fields.Decimal(required=True, as_string=False, places=2)
    min_order_amount = fields.Decimal(load_default=Decimal("0.00"), as_string=False, places=2)
    max_discount = fields.Decimal(load_default=None, allow_none=True, as_string=False, places=2)
    valid_from = fields.DateTime(load_default=None, allow_none=True)
    valid_to = fields.DateTime(load_default=None, allow_none=True)
    usage_limit = fields.Integer(
        load_default=None, allow_none=True, validate=validate.Range(min=1)
    )
    is_active = fields.Boolean(load_default=True)

    @pre_load
    def normalize_code(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("code"), str):
            updated = dict(data)
            updated["code"] = updated["code"].strip().upper()
            return updated
        return data

    @validates_schema
    def validate_values(self, data, **kwargs):
        if data.get("value") is not None and data["value"] <= 0:
            raise ValidationError({"value": ["Discount value must be > 0"]})
        if data.get("type") == "percent" and data.get("value") is not None and data["value"] > 100:
            raise ValidationError({"value": ["Percentage discount cannot exceed 100"]})
        if data.get("min_order_amount") is not None and data["min_order_amount"] < 0:
            raise ValidationError({"min_order_amount": ["min_order_amount must be >= 0"]})
        if data.get("max_discount") is not None and data["max_discount"] < 0:
            raise ValidationError({"max_discount": ["max_discount must be >= 0"]})
        if data.get("valid_from") and data.get("valid_to"):
            if data["valid_to"] < data["valid_from"]:
                raise ValidationError({"valid_to": ["valid_to must be >= valid_from"]})


class DiscountUpdateSchema(Schema):
    code = fields.String(validate=validate.Length(min=1, max=50))
    type = fields.String(validate=validate.OneOf(VALID_DISCOUNT_TYPES))
    value = fields.Decimal(as_string=False, places=2)
    min_order_amount = fields.Decimal(as_string=False, places=2)
    max_discount = fields.Decimal(allow_none=True, as_string=False, places=2)
    valid_from = fields.DateTime(allow_none=True)
    valid_to = fields.DateTime(allow_none=True)
    usage_limit = fields.Integer(allow_none=True, validate=validate.Range(min=1))
    is_active = fields.Boolean()

    @pre_load
    def normalize_code(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("code"), str):
            updated = dict(data)
            updated["code"] = updated["code"].strip().upper()
            return updated
        return data

    @validates_schema
    def validate_values(self, data, **kwargs):
        if data.get("value") is not None and data["value"] <= 0:
            raise ValidationError({"value": ["Discount value must be > 0"]})
        if data.get("type") == "percent" and data.get("value") is not None and data["value"] > 100:
            raise ValidationError({"value": ["Percentage discount cannot exceed 100"]})
        if data.get("min_order_amount") is not None and data["min_order_amount"] < 0:
            raise ValidationError({"min_order_amount": ["min_order_amount must be >= 0"]})
        if data.get("max_discount") is not None and data["max_discount"] < 0:
            raise ValidationError({"max_discount": ["max_discount must be >= 0"]})
        if data.get("valid_from") and data.get("valid_to"):
            if data["valid_to"] < data["valid_from"]:
                raise ValidationError({"valid_to": ["valid_to must be >= valid_from"]})
