from decimal import Decimal

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema


class RegisterSchema(Schema):
    cafe_name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    slug = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=150))
    owner_name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    email = fields.Email(required=True, validate=validate.Length(max=255))
    password = fields.String(required=True, validate=validate.Length(min=6, max=128))
    phone = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))
    cafe_email = fields.Email(load_default=None, allow_none=True, validate=validate.Length(max=255))
    address = fields.String(load_default=None, allow_none=True)
    currency = fields.String(load_default="INR", validate=validate.Length(min=1, max=10))
    tax_percent = fields.Decimal(load_default=Decimal("5.00"), as_string=False, places=2)

    @pre_load
    def normalize_input(self, data, **kwargs):
        if not isinstance(data, dict):
            return data
        normalized = dict(data)
        if "cafe" in normalized and isinstance(normalized["cafe"], dict):
            cafe_data = normalized.pop("cafe")
            normalized.setdefault("cafe_name", cafe_data.get("name") or cafe_data.get("cafe_name"))
            normalized.setdefault("slug", cafe_data.get("slug"))
            normalized.setdefault("phone", cafe_data.get("phone"))
            normalized.setdefault("address", cafe_data.get("address"))
            normalized.setdefault("currency", cafe_data.get("currency"))
            normalized.setdefault("tax_percent", cafe_data.get("tax_percent"))
            normalized.setdefault("cafe_email", cafe_data.get("email"))
        if not normalized.get("owner_name") and normalized.get("name"):
            normalized["owner_name"] = normalized.pop("name")
        if isinstance(normalized.get("email"), str):
            normalized["email"] = normalized["email"].strip().lower()
        if isinstance(normalized.get("cafe_name"), str):
            normalized["cafe_name"] = normalized["cafe_name"].strip()
        if isinstance(normalized.get("owner_name"), str):
            normalized["owner_name"] = normalized["owner_name"].strip()
        return normalized

    @validates_schema
    def validate_tax_percent(self, data, **kwargs):
        tax = data.get("tax_percent")
        if tax is not None and (tax < 0 or tax > 100):
            raise ValidationError({"tax_percent": ["tax_percent must be between 0 and 100"]})


class LoginSchema(Schema):
    email = fields.Email(required=True)
    password = fields.String(required=True, validate=validate.Length(min=1))

    @pre_load
    def normalize_email(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("email"), str):
            updated = dict(data)
            updated["email"] = updated["email"].strip().lower()
            return updated
        return data


class ChangePasswordSchema(Schema):
    current_password = fields.String(required=True, validate=validate.Length(min=1))
    new_password = fields.String(required=True, validate=validate.Length(min=6, max=128))

    @pre_load
    def normalize_aliases(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if "current_password" not in updated and "old_password" in updated:
                updated["current_password"] = updated.pop("old_password")
            return updated
        return data
