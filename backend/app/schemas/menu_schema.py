from decimal import Decimal

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema

from app.utils.helpers import parse_time_value


class TimeStringField(fields.Field):
    """Marshmallow field accepting HH:MM or HH:MM:SS time strings."""

    def _deserialize(self, value, attr, data, **kwargs):
        if value is None or value == "":
            return None
        try:
            return parse_time_value(value)
        except Exception as exc:
            raise ValidationError("Invalid time format. Use HH:MM or HH:MM:SS.") from exc


class CategoryCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=120))
    display_order = fields.Integer(load_default=0, validate=validate.Range(min=0))
    is_active = fields.Boolean(load_default=True)

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data


class CategoryUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=120))
    display_order = fields.Integer(validate=validate.Range(min=0))
    is_active = fields.Boolean()

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data


class CategoryOrderItemSchema(Schema):
    category_id = fields.Integer(required=True, validate=validate.Range(min=1))
    display_order = fields.Integer(required=True, validate=validate.Range(min=0))


class CategoryReorderSchema(Schema):
    categories = fields.List(
        fields.Nested(CategoryOrderItemSchema),
        required=True,
        validate=validate.Length(min=1),
    )

    @pre_load
    def normalize_input(self, data, **kwargs):
        if not isinstance(data, dict):
            return data
        updated = dict(data)
        if "category_ids" in updated and isinstance(updated["category_ids"], list):
            updated["categories"] = [
                {"category_id": cid, "display_order": idx}
                for idx, cid in enumerate(updated.pop("category_ids"))
            ]
        elif "items" in updated and "categories" not in updated:
            updated["categories"] = updated.pop("items")
        if "categories" in updated and isinstance(updated["categories"], list):
            norm_list = []
            for idx, entry in enumerate(updated["categories"]):
                if isinstance(entry, dict):
                    item = dict(entry)
                    if "category_id" not in item and "id" in item:
                        item["category_id"] = item.pop("id")
                    if "display_order" not in item and "order" in item:
                        item["display_order"] = item.pop("order")
                    item.setdefault("display_order", idx)
                    norm_list.append(item)
                else:
                    norm_list.append(entry)
            updated["categories"] = norm_list
        return updated


class VariantInputSchema(Schema):
    label = fields.String(required=True, validate=validate.Length(min=1, max=100))
    price = fields.Decimal(required=True, as_string=False, places=2)
    is_default = fields.Boolean(load_default=False)

    @pre_load
    def strip_label(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("label"), str):
            updated = dict(data)
            updated["label"] = updated["label"].strip()
            return updated
        return data

    @validates_schema
    def validate_price(self, data, **kwargs):
        if data.get("price") is not None and data["price"] < 0:
            raise ValidationError({"price": ["Price must be >= 0"]})


class VariantUpdateSchema(Schema):
    label = fields.String(validate=validate.Length(min=1, max=100))
    price = fields.Decimal(as_string=False, places=2)
    is_default = fields.Boolean()

    @pre_load
    def strip_label(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("label"), str):
            updated = dict(data)
            updated["label"] = updated["label"].strip()
            return updated
        return data

    @validates_schema
    def validate_price(self, data, **kwargs):
        if data.get("price") is not None and data["price"] < 0:
            raise ValidationError({"price": ["Price must be >= 0"]})


class VariantReplaceSchema(Schema):
    variants = fields.List(fields.Nested(VariantInputSchema), required=True)

    @pre_load
    def normalize_list(self, data, **kwargs):
        if isinstance(data, list):
            return {"variants": data}
        return data


class MenuItemCreateSchema(Schema):
    category_id = fields.Integer(required=True, validate=validate.Range(min=1))
    name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    description = fields.String(load_default=None, allow_none=True)
    base_price = fields.Decimal(required=True, as_string=False, places=2)
    image_url = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
    is_veg = fields.Boolean(load_default=True)
    is_available = fields.Boolean(load_default=True)
    prep_time_min = fields.Integer(
        load_default=10, allow_none=True, validate=validate.Range(min=0)
    )
    available_from = TimeStringField(load_default=None, allow_none=True)
    available_to = TimeStringField(load_default=None, allow_none=True)
    variants = fields.List(fields.Nested(VariantInputSchema), load_default=None, allow_none=True)
    addon_group_ids = fields.List(
        fields.Integer(validate=validate.Range(min=1)), load_default=None, allow_none=True
    )

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data

    @validates_schema
    def validate_price(self, data, **kwargs):
        if data.get("base_price") is not None and data["base_price"] < 0:
            raise ValidationError({"base_price": ["base_price must be >= 0"]})


class MenuItemUpdateSchema(Schema):
    category_id = fields.Integer(validate=validate.Range(min=1))
    name = fields.String(validate=validate.Length(min=1, max=150))
    description = fields.String(allow_none=True)
    base_price = fields.Decimal(as_string=False, places=2)
    image_url = fields.String(allow_none=True, validate=validate.Length(max=500))
    is_veg = fields.Boolean()
    is_available = fields.Boolean()
    prep_time_min = fields.Integer(allow_none=True, validate=validate.Range(min=0))
    available_from = TimeStringField(allow_none=True)
    available_to = TimeStringField(allow_none=True)

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data

    @validates_schema
    def validate_price(self, data, **kwargs):
        if data.get("base_price") is not None and data["base_price"] < 0:
            raise ValidationError({"base_price": ["base_price must be >= 0"]})


class AvailabilityToggleSchema(Schema):
    is_available = fields.Boolean(load_default=None, allow_none=True)


class AddonCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=120))
    price = fields.Decimal(load_default=Decimal("0.00"), as_string=False, places=2)
    is_available = fields.Boolean(load_default=True)

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data

    @validates_schema
    def validate_price(self, data, **kwargs):
        if data.get("price") is not None and data["price"] < 0:
            raise ValidationError({"price": ["price must be >= 0"]})


class AddonUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=120))
    price = fields.Decimal(as_string=False, places=2)
    is_available = fields.Boolean()

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data

    @validates_schema
    def validate_price(self, data, **kwargs):
        if data.get("price") is not None and data["price"] < 0:
            raise ValidationError({"price": ["price must be >= 0"]})


class AddonGroupCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=120))
    min_select = fields.Integer(load_default=0, validate=validate.Range(min=0))
    max_select = fields.Integer(load_default=1, validate=validate.Range(min=1))
    addons = fields.List(fields.Nested(AddonCreateSchema), load_default=None, allow_none=True)

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data

    @validates_schema
    def validate_bounds(self, data, **kwargs):
        min_sel = data.get("min_select", 0)
        max_sel = data.get("max_select", 1)
        if max_sel < min_sel:
            raise ValidationError({"max_select": ["max_select must be >= min_select"]})


class AddonGroupUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=120))
    min_select = fields.Integer(validate=validate.Range(min=0))
    max_select = fields.Integer(validate=validate.Range(min=1))

    @pre_load
    def strip_name(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("name"), str):
            updated = dict(data)
            updated["name"] = updated["name"].strip()
            return updated
        return data

    @validates_schema
    def validate_bounds(self, data, **kwargs):
        if "min_select" in data and "max_select" in data:
            if data["max_select"] < data["min_select"]:
                raise ValidationError({"max_select": ["max_select must be >= min_select"]})


class ItemAddonGroupsAttachSchema(Schema):
    addon_group_ids = fields.List(
        fields.Integer(validate=validate.Range(min=1)), required=True
    )

    @pre_load
    def normalize_keys(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if "addon_group_ids" not in updated and "group_ids" in updated:
                updated["addon_group_ids"] = updated.pop("group_ids")
            return updated
        return data
