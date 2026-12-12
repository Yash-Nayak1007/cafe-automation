from marshmallow import Schema, fields, pre_load, validate


VALID_ROLES = ("owner", "manager", "staff")


class UserCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    email = fields.Email(required=True, validate=validate.Length(max=255))
    password = fields.String(required=True, validate=validate.Length(min=6, max=128))
    role = fields.String(required=True, validate=validate.OneOf(VALID_ROLES))
    is_active = fields.Boolean(load_default=True)

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if isinstance(updated.get("email"), str):
                updated["email"] = updated["email"].strip().lower()
            if isinstance(updated.get("name"), str):
                updated["name"] = updated["name"].strip()
            return updated
        return data


class UserUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=150))
    email = fields.Email(validate=validate.Length(max=255))
    password = fields.String(validate=validate.Length(min=6, max=128))
    role = fields.String(validate=validate.OneOf(VALID_ROLES))
    is_active = fields.Boolean()

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if isinstance(updated.get("email"), str):
                updated["email"] = updated["email"].strip().lower()
            if isinstance(updated.get("name"), str):
                updated["name"] = updated["name"].strip()
            return updated
        return data


class UserActiveSchema(Schema):
    is_active = fields.Boolean(required=True)
