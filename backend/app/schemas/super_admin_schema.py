from decimal import Decimal

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema


VALID_PLATFORM_ROLES = ("super_admin", "billing_admin", "support_admin")
VALID_SUB_STATUSES = ("trial", "active", "past_due", "expired", "cancelled")
VALID_BILLING_CYCLES = ("monthly", "yearly")
VALID_INVOICE_STATUSES = ("pending", "paid", "failed", "void")
VALID_COUPON_TYPES = ("percent", "flat")
VALID_ANNOUNCEMENT_SEVERITIES = ("info", "warning", "critical")
VALID_ANNOUNCEMENT_TARGETS = ("all", "cafes", "food_courts", "staff")
VALID_TICKET_PRIORITIES = ("low", "medium", "high", "urgent")
VALID_TICKET_STATUSES = ("open", "in_progress", "resolved", "closed")


class SuperAdminCafeCreateSchema(Schema):
    cafe_name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    slug = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=150))
    owner_name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    email = fields.Email(required=True, validate=validate.Length(max=255))
    password = fields.String(required=True, validate=validate.Length(min=6, max=128))
    phone = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))
    cafe_email = fields.Email(load_default=None, allow_none=True, validate=validate.Length(max=255))
    address = fields.String(load_default=None, allow_none=True)
    cuisine = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=120))
    logo_url = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
    currency = fields.String(load_default="INR", validate=validate.Length(min=1, max=10))
    tax_percent = fields.Decimal(load_default=Decimal("5.00"), as_string=False, places=2)
    status = fields.String(
        load_default="active", validate=validate.OneOf(("pending_approval", "active"))
    )
    food_court_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    outlet_type = fields.String(load_default=None, allow_none=True, validate=validate.OneOf(("cafe", "stall")))
    token_prefix = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=8))
    online_incentive_type = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(("none", "percent", "flat"))
    )
    online_incentive_value = fields.Decimal(load_default=None, allow_none=True, as_string=False, places=2)
    online_incentive_cap = fields.Decimal(load_default=None, allow_none=True, as_string=False, places=2)
    prioritise_paid_orders = fields.Boolean(load_default=None, allow_none=True)
    plan_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict):
            updated = dict(data)
            if isinstance(updated.get("email"), str):
                updated["email"] = updated["email"].strip().lower()
            return updated
        return data


class SuperAdminCafeUpdateSchema(Schema):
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
    block_customer_orders = fields.Boolean()
    food_court_id = fields.Integer(allow_none=True, validate=validate.Range(min=1))
    outlet_type = fields.String(validate=validate.OneOf(("cafe", "stall")))
    token_prefix = fields.String(validate=validate.Length(min=1, max=8))
    online_incentive_type = fields.String(validate=validate.OneOf(("none", "percent", "flat")))
    online_incentive_value = fields.Decimal(as_string=False, places=2)
    online_incentive_cap = fields.Decimal(allow_none=True, as_string=False, places=2)
    prioritise_paid_orders = fields.Boolean()
    feature_overrides = fields.Dict(allow_none=True)


class CafeSuspendSchema(Schema):
    reason = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
    block_customer_orders = fields.Boolean(load_default=False)


class CafeSoftDeleteSchema(Schema):
    retention_days = fields.Integer(load_default=30, validate=validate.Range(min=1, max=3650))


class ResetPasswordSchema(Schema):
    new_password = fields.String(required=True, validate=validate.Length(min=6, max=128))


class FoodCourtCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    slug = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=150))
    address = fields.String(load_default=None, allow_none=True)
    logo_url = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=500))
    contact_phone = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))
    contact_email = fields.Email(load_default=None, allow_none=True, validate=validate.Length(max=255))
    is_active = fields.Boolean(load_default=True)


class FoodCourtManagerAssignSchema(Schema):
    user_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    name = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=150))
    email = fields.Email(load_default=None, allow_none=True, validate=validate.Length(max=255))
    password = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=6, max=128))

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("email"), str):
            updated = dict(data)
            updated["email"] = updated["email"].strip().lower()
            return updated
        return data


class PlanCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=100))
    slug = fields.String(load_default=None, allow_none=True, validate=validate.Length(min=1, max=100))
    description = fields.String(load_default=None, allow_none=True)
    price_monthly = fields.Decimal(load_default=Decimal("0.00"), as_string=False, places=2)
    price_yearly = fields.Decimal(load_default=Decimal("0.00"), as_string=False, places=2)
    limits = fields.Dict(load_default=dict)
    feature_flags = fields.Dict(load_default=dict)
    trial_days = fields.Integer(load_default=14, validate=validate.Range(min=0, max=365))
    commission_percent = fields.Decimal(load_default=Decimal("0.00"), as_string=False, places=2)
    is_active = fields.Boolean(load_default=True)


class PlanUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=100))
    slug = fields.String(validate=validate.Length(min=1, max=100))
    description = fields.String(allow_none=True)
    price_monthly = fields.Decimal(as_string=False, places=2)
    price_yearly = fields.Decimal(as_string=False, places=2)
    limits = fields.Dict()
    feature_flags = fields.Dict()
    trial_days = fields.Integer(validate=validate.Range(min=0, max=365))
    commission_percent = fields.Decimal(as_string=False, places=2)
    is_active = fields.Boolean()


class SubscriptionAssignSchema(Schema):
    cafe_id = fields.Integer(required=True, validate=validate.Range(min=1))
    plan_id = fields.Integer(required=True, validate=validate.Range(min=1))
    billing_cycle = fields.String(
        load_default="monthly", validate=validate.OneOf(VALID_BILLING_CYCLES)
    )
    start_as_trial = fields.Boolean(load_default=False)
    coupon_code = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    commission_percent = fields.Decimal(
        load_default=None, allow_none=True, as_string=False, places=2
    )
    generate_invoice = fields.Boolean(load_default=True)
    billing_gstin = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))


class SubscriptionChangePlanSchema(Schema):
    plan_id = fields.Integer(required=True, validate=validate.Range(min=1))
    billing_cycle = fields.String(
        load_default=None, allow_none=True, validate=validate.OneOf(VALID_BILLING_CYCLES)
    )
    coupon_code = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    commission_percent = fields.Decimal(
        load_default=None, allow_none=True, as_string=False, places=2
    )
    generate_invoice = fields.Boolean(load_default=True)
    effective = fields.String(
        load_default="auto", validate=validate.OneOf(("auto", "immediate", "next_cycle"))
    )


class SubscriptionExtendSchema(Schema):
    days = fields.Integer(required=True, validate=validate.Range(min=1, max=3650))


class SubscriptionPastDueSchema(Schema):
    grace_days = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=0, max=90))
    create_failed_invoice = fields.Boolean(load_default=True)


class CouponCreateSchema(Schema):
    code = fields.String(required=True, validate=validate.Length(min=1, max=50))
    type = fields.String(required=True, validate=validate.OneOf(VALID_COUPON_TYPES))
    value = fields.Decimal(required=True, as_string=False, places=2)
    valid_from = fields.DateTime(load_default=None, allow_none=True)
    valid_to = fields.DateTime(load_default=None, allow_none=True)
    usage_limit = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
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
            raise ValidationError({"value": ["Coupon value must be > 0"]})
        if data.get("type") == "percent" and data.get("value") is not None and data["value"] > 100:
            raise ValidationError({"value": ["Percent coupon cannot exceed 100"]})


class CouponUpdateSchema(Schema):
    code = fields.String(validate=validate.Length(min=1, max=50))
    type = fields.String(validate=validate.OneOf(VALID_COUPON_TYPES))
    value = fields.Decimal(as_string=False, places=2)
    valid_from = fields.DateTime(allow_none=True)
    valid_to = fields.DateTime(allow_none=True)
    usage_limit = fields.Integer(allow_none=True, validate=validate.Range(min=1))
    is_active = fields.Boolean()


class InvoiceCreateSchema(Schema):
    cafe_id = fields.Integer(required=True, validate=validate.Range(min=1))
    subscription_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    plan_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    subtotal = fields.Decimal(required=True, as_string=False, places=2)
    gst_percent = fields.Decimal(load_default=None, allow_none=True, as_string=False, places=2)
    coupon_code = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=50))
    billing_gstin = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=30))
    status = fields.String(load_default="pending", validate=validate.OneOf(VALID_INVOICE_STATUSES))
    notes = fields.String(load_default=None, allow_none=True)


class InvoiceUpdateSchema(Schema):
    status = fields.String(required=True, validate=validate.OneOf(VALID_INVOICE_STATUSES))
    notes = fields.String(load_default=None, allow_none=True)


class PlatformAdminCreateSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=150))
    email = fields.Email(required=True, validate=validate.Length(max=255))
    password = fields.String(required=True, validate=validate.Length(min=6, max=128))
    platform_role = fields.String(required=True, validate=validate.OneOf(VALID_PLATFORM_ROLES))
    is_active = fields.Boolean(load_default=True)

    @pre_load
    def normalize_input(self, data, **kwargs):
        if isinstance(data, dict) and isinstance(data.get("email"), str):
            updated = dict(data)
            updated["email"] = updated["email"].strip().lower()
            return updated
        return data


class PlatformUserUpdateSchema(Schema):
    name = fields.String(validate=validate.Length(min=1, max=150))
    is_active = fields.Boolean()
    platform_role = fields.String(allow_none=True, validate=validate.OneOf(VALID_PLATFORM_ROLES))


class AnnouncementCreateSchema(Schema):
    title = fields.String(required=True, validate=validate.Length(min=1, max=200))
    message = fields.String(required=True, validate=validate.Length(min=1))
    severity = fields.String(
        load_default="info", validate=validate.OneOf(VALID_ANNOUNCEMENT_SEVERITIES)
    )
    target_audience = fields.String(
        load_default="all", validate=validate.OneOf(VALID_ANNOUNCEMENT_TARGETS)
    )
    is_active = fields.Boolean(load_default=True)
    starts_at = fields.DateTime(load_default=None, allow_none=True)
    ends_at = fields.DateTime(load_default=None, allow_none=True)


class AnnouncementUpdateSchema(Schema):
    title = fields.String(validate=validate.Length(min=1, max=200))
    message = fields.String(validate=validate.Length(min=1))
    severity = fields.String(validate=validate.OneOf(VALID_ANNOUNCEMENT_SEVERITIES))
    target_audience = fields.String(validate=validate.OneOf(VALID_ANNOUNCEMENT_TARGETS))
    is_active = fields.Boolean()
    starts_at = fields.DateTime(allow_none=True)
    ends_at = fields.DateTime(allow_none=True)


class SupportTicketCreateSchema(Schema):
    cafe_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    food_court_id = fields.Integer(load_default=None, allow_none=True, validate=validate.Range(min=1))
    subject = fields.String(required=True, validate=validate.Length(min=1, max=200))
    description = fields.String(required=True, validate=validate.Length(min=1))
    priority = fields.String(
        load_default="medium", validate=validate.OneOf(VALID_TICKET_PRIORITIES)
    )


class SupportTicketUpdateSchema(Schema):
    status = fields.String(validate=validate.OneOf(VALID_TICKET_STATUSES))
    priority = fields.String(validate=validate.OneOf(VALID_TICKET_PRIORITIES))
    assigned_to_user_id = fields.Integer(allow_none=True, validate=validate.Range(min=1))
    resolution_notes = fields.String(allow_none=True)


class CafeNoteCreateSchema(Schema):
    content = fields.String(required=True, validate=validate.Length(min=1))
    is_internal = fields.Boolean(load_default=True)


class PlatformSettingsUpdateSchema(Schema):
    settings = fields.Dict(required=True)

