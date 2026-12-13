from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema


class CafeTableCreateSchema(Schema):
    table_no = fields.String(required=True, validate=validate.Length(min=1, max=50))
    label = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=100))
    capacity = fields.Integer(
        load_default=None, allow_none=True, validate=validate.Range(min=1, max=100)
    )
    is_active = fields.Boolean(load_default=True)

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if updated.get("table_no") is not None:
                updated["table_no"] = str(updated["table_no"]).strip()
            if isinstance(updated.get("label"), str):
                updated["label"] = updated["label"].strip() or None
            return updated
        return data


class CafeTableUpdateSchema(Schema):
    table_no = fields.String(validate=validate.Length(min=1, max=50))
    label = fields.String(allow_none=True, validate=validate.Length(max=100))
    capacity = fields.Integer(allow_none=True, validate=validate.Range(min=1, max=100))
    is_active = fields.Boolean()

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if updated.get("table_no") is not None:
                updated["table_no"] = str(updated["table_no"]).strip()
            if isinstance(updated.get("label"), str):
                updated["label"] = updated["label"].strip() or None
            return updated
        return data


class CafeTableBulkCreateSchema(Schema):
    start_no = fields.Integer(load_default=1, validate=validate.Range(min=1, max=10000))
    end_no = fields.Integer(required=True, validate=validate.Range(min=1, max=10000))
    prefix = fields.String(load_default="", validate=validate.Length(max=20))
    capacity = fields.Integer(
        load_default=None, allow_none=True, validate=validate.Range(min=1, max=100)
    )

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if "count" in updated and "end_no" not in updated:
                updated["end_no"] = updated.pop("count")
            if isinstance(updated.get("prefix"), str):
                updated["prefix"] = updated["prefix"].strip()
            return updated
        return data

    @validates_schema
    def validate_range(self, data, **kwargs):
        start_no = data.get("start_no", 1)
        end_no = data.get("end_no", 1)
        if end_no < start_no:
            raise ValidationError({"end_no": ["end_no must be >= start_no"]})
        if (end_no - start_no + 1) > 200:
            raise ValidationError({"end_no": ["Cannot generate more than 200 tables at once"]})

