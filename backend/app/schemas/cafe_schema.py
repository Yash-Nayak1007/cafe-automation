from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema


VALID_INCENTIVE_TYPES = ("none", "percent", "flat")


def normalize_cafe_incentive_inputs(data: dict) -> dict:
    updated = dict(data)
    if isinstance(updated.get("token_prefix"), str):
        prefix = "".join(ch for ch in updated["token_prefix"].strip().upper() if ch.isalnum())
        updated["token_prefix"] = prefix or "A"
    if isinstance(updated.get("online_incentive_type"), str):
        updated["online_incentive_type"] = updated["online_incentive_type"].strip().lower()
    if updated.get("online_incentive_type") == "none":
        updated.setdefault("online_incentive_value", 0)
    return updated


def validate_incentive_fields(data: dict) -> None:
    inc_type = data.get("online_incentive_type")
    inc_val = data.get("online_incentive_value")
    inc_cap = data.get("online_incentive_cap")
    if inc_val is not None and inc_val < 0:
        raise ValidationError(
            {"online_incentive_value": ["online_incentive_value cannot be negative"]}
        )
    if inc_type == "percent" and inc_val is not None and inc_val > 100:
        raise ValidationError(
            {"online_incentive_value": ["Percentage incentive cannot exceed 100%"]}
        )
    if inc_cap is not None and inc_cap < 0:
        raise ValidationError(
            {"online_incentive_cap": ["online_incentive_cap cannot be negative"]}
        )


class CafeUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=150))
    slug = fields.String(validate=validate.Length(min=1, max=150))
    owner_name = fields.String(validate=validate.Length(min=1, max=150))
    phone = fields.String(allow_none=True, validate=validate.Length(max=30))
    email = fields.Email(allow_none=True, validate=validate.Length(max=255))
    address = fields.String(allow_none=True)
    cuisine = fields.String(allow_none=True, validate=validate.Length(max=120))
    logo_url = fields.String(allow_none=True, validate=validate.Length(max=500))
    currency = fields.String(validate=validate.Length(min=1, max=10))
    tax_percent = fields.Decimal(as_string=False, places=2)
    is_active = fields.Boolean()
    is_open = fields.Boolean()
    token_prefix = fields.String(validate=validate.Length(min=1, max=8))
    online_incentive_type = fields.String(validate=validate.OneOf(VALID_INCENTIVE_TYPES))
    online_incentive_value = fields.Decimal(as_string=False, places=2)
    online_incentive_cap = fields.Decimal(allow_none=True, as_string=False, places=2)
    prioritise_paid_orders = fields.Boolean()

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            return normalize_cafe_incentive_inputs(data)
        return data

    @validates_schema
    def validate_tax_percent_and_incentive(self, data, **kwargs):
        tax = data.get("tax_percent")
        if tax is not None and (tax < 0 or tax > 100):
            raise ValidationError({"tax_percent": ["tax_percent must be between 0 and 100"]})
        validate_incentive_fields(data)
