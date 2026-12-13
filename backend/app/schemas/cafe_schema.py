from marshmallow import Schema, ValidationError, fields, validate, validates_schema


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

    @validates_schema
    def validate_tax_percent(self, data, **kwargs):
        tax = data.get("tax_percent")
        if tax is not None and (tax < 0 or tax > 100):
            raise ValidationError({"tax_percent": ["tax_percent must be between 0 and 100"]})
