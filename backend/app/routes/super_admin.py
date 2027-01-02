from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, current_app, g, request
from sqlalchemy import func, or_

from app.extensions import db
from app.models.cafe import Cafe
from app.models.food_court import FoodCourt, FoodCourtTable
from app.models.menu_item import MenuItem
from app.models.order import Order
from app.models.platform import (
    Announcement,
    AuditLog,
    CafeNote,
    Invoice,
    LoginHistory,
    Plan,
    Subscription,
    SubscriptionCoupon,
    SupportTicket,
    UserSession,
)
from app.models.user import User
from app.routes.auth import issue_user_token, superadmin_login_handler
from app.schemas.food_court_schema import (
    FoodCourtStallAssignSchema,
    FoodCourtUpdateSchema,
)
from app.schemas.super_admin_schema import (
    AnnouncementCreateSchema,
    AnnouncementUpdateSchema,
    CafeNoteCreateSchema,
    CafeSoftDeleteSchema,
    CafeSuspendSchema,
    CouponCreateSchema,
    CouponUpdateSchema,
    FoodCourtCreateSchema,
    FoodCourtManagerAssignSchema,
    InvoiceCreateSchema,
    InvoiceUpdateSchema,
    PlanCreateSchema,
    PlanUpdateSchema,
    PlatformAdminCreateSchema,
    PlatformSettingsUpdateSchema,
    PlatformUserUpdateSchema,
    ResetPasswordSchema,
    SubscriptionAssignSchema,
    SubscriptionChangePlanSchema,
    SubscriptionExtendSchema,
    SubscriptionPastDueSchema,
    SuperAdminCafeCreateSchema,
    SuperAdminCafeUpdateSchema,
    SupportTicketCreateSchema,
    SupportTicketUpdateSchema,
)
from app.schemas.table_schema import (
    CafeTableBulkCreateSchema,
    CafeTableCreateSchema,
    CafeTableUpdateSchema,
)
from app.services.food_court_service import build_food_court_reports
from app.services.qr_service import build_cafe_qr_url, build_stall_qr_url, generate_qr_png_bytes
from app.services.subscription_service import (
    assign_subscription,
    change_subscription_plan,
    create_gst_invoice,
    extend_subscription,
    get_latest_cafe_subscription,
    mark_invoice_paid,
    mark_subscription_past_due,
    release_invoice_commission_orders,
)
from app.services.super_admin_service import (
    build_platform_analytics,
    export_cafe_data_bundle,
    get_platform_settings_dict,
    record_audit_log,
    revoke_cafe_tokens,
    revoke_user_tokens,
    update_platform_settings,
)
from app.utils.decorators import platform_role_required
from app.utils.error_handlers import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.utils.helpers import (
    generate_unique_slug,
    get_json_body,
    parse_optional_bool,
    parse_optional_int,
    parse_pagination,
    slugify,
)

super_admin_bp = Blueprint("super_admin", __name__, url_prefix="/superadmin")
super_admin_bp.add_url_rule("/login", view_func=superadmin_login_handler, methods=["POST"])

sa_cafe_create_schema = SuperAdminCafeCreateSchema()
sa_cafe_update_schema = SuperAdminCafeUpdateSchema()
sa_cafe_suspend_schema = CafeSuspendSchema()
sa_cafe_soft_delete_schema = CafeSoftDeleteSchema()
reset_password_schema = ResetPasswordSchema()
fc_create_schema = FoodCourtCreateSchema()
fc_update_schema = FoodCourtUpdateSchema()
fc_stall_assign_schema = FoodCourtStallAssignSchema()
fc_manager_assign_schema = FoodCourtManagerAssignSchema()
plan_create_schema = PlanCreateSchema()
plan_update_schema = PlanUpdateSchema()
sub_assign_schema = SubscriptionAssignSchema()
sub_change_plan_schema = SubscriptionChangePlanSchema()
sub_extend_schema = SubscriptionExtendSchema()
sub_past_due_schema = SubscriptionPastDueSchema()
coupon_create_schema = CouponCreateSchema()
coupon_update_schema = CouponUpdateSchema()
invoice_create_schema = InvoiceCreateSchema()
invoice_update_schema = InvoiceUpdateSchema()
platform_admin_create_schema = PlatformAdminCreateSchema()
platform_user_update_schema = PlatformUserUpdateSchema()
announcement_create_schema = AnnouncementCreateSchema()
announcement_update_schema = AnnouncementUpdateSchema()
ticket_create_schema = SupportTicketCreateSchema()
ticket_update_schema = SupportTicketUpdateSchema()
cafe_note_create_schema = CafeNoteCreateSchema()
platform_settings_update_schema = PlatformSettingsUpdateSchema()
table_create_schema = CafeTableCreateSchema()
table_update_schema = CafeTableUpdateSchema()
table_bulk_schema = CafeTableBulkCreateSchema()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _frontend_base_url() -> str:
    return (current_app.config.get("FRONTEND_URL") or "http://localhost:5173").rstrip("/")


# ---------------------------------------------------------------------------
# 1. Platform Cafes Management
# ---------------------------------------------------------------------------
@super_admin_bp.get("/cafes")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_platform_cafes():
    limit, offset = parse_pagination(default_limit=20, max_limit=100)
    search = request.args.get("search")
    status_filter = request.args.get("status")
    sub_status_filter = request.args.get("subscription_status")
    is_active_filter = parse_optional_bool(request.args.get("is_active"), "is_active")

    query = Cafe.query
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Cafe.name.ilike(pattern),
                Cafe.slug.ilike(pattern),
                Cafe.owner_name.ilike(pattern),
                Cafe.email.ilike(pattern),
            )
        )
    if status_filter:
        query = query.filter(Cafe.status == status_filter.strip().lower())
    if is_active_filter is not None:
        query = query.filter(Cafe.is_active.is_(is_active_filter))

    if sub_status_filter:
        target_sub_status = sub_status_filter.strip().lower()
        matching_cafe_ids = [
            row.cafe_id
            for row in Subscription.query.filter_by(status=target_sub_status).all()
        ]
        query = query.filter(Cafe.cafe_id.in_(matching_cafe_ids or [-1]))

    total = query.count()
    cafes = query.order_by(Cafe.cafe_id.desc()).limit(limit).offset(offset).all()

    enriched = []
    for cafe in cafes:
        sub = get_latest_cafe_subscription(cafe.cafe_id)
        d = cafe.to_dict()
        d["subscription"] = sub.to_dict(include_plan=True) if sub else None
        d["items_count"] = MenuItem.query.filter_by(cafe_id=cafe.cafe_id, is_deleted=False).count()
        d["staff_count"] = User.query.filter_by(cafe_id=cafe.cafe_id).count()
        d["orders_count"] = Order.query.filter_by(cafe_id=cafe.cafe_id).count()
        enriched.append(d)

    return {
        "cafes": enriched,
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.get("/cafes/<int:cafe_id>")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def get_platform_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    sub = get_latest_cafe_subscription(cafe.cafe_id)
    users = User.query.filter_by(cafe_id=cafe.cafe_id).order_by(User.user_id.asc()).all()
    invoices = (
        Invoice.query.filter_by(cafe_id=cafe.cafe_id)
        .order_by(Invoice.created_at.desc())
        .limit(20)
        .all()
    )
    notes = (
        CafeNote.query.filter_by(cafe_id=cafe.cafe_id)
        .order_by(CafeNote.created_at.desc())
        .all()
    )
    return {
        "cafe": cafe.to_dict(),
        "subscription": sub.to_dict(include_plan=True) if sub else None,
        "users": [u.to_dict() for u in users],
        "invoices": [i.to_dict() for i in invoices],
        "notes": [n.to_dict() for n in notes],
        "counts": {
            "menu_items": MenuItem.query.filter_by(cafe_id=cafe.cafe_id, is_deleted=False).count(),
            "staff": len(users),
            "orders": Order.query.filter_by(cafe_id=cafe.cafe_id).count(),
        },
    }, 200


@super_admin_bp.post("/cafes")
@platform_role_required("super_admin")
def create_platform_cafe():
    payload = sa_cafe_create_schema.load(get_json_body())

    if User.query.filter_by(email=payload["email"]).first() is not None:
        raise ConflictError("An account with this email already exists")

    requested_slug = payload.get("slug")
    if requested_slug:
        normalized_slug = slugify(requested_slug)
        if Cafe.query.filter_by(slug=normalized_slug).first() is not None:
            raise ConflictError(f"Cafe slug '{normalized_slug}' is already taken")
        cafe_slug = normalized_slug
    else:
        cafe_slug = generate_unique_slug(
            payload["cafe_name"],
            lambda c: Cafe.query.filter_by(slug=c).first() is not None,
        )

    resolved_fc_id = payload.get("food_court_id")
    resolved_outlet_type = payload.get("outlet_type") or ("stall" if resolved_fc_id else "cafe")
    resolved_prefix = (payload.get("token_prefix") or "A").strip().upper() or "A"

    cafe = Cafe(
        name=payload["cafe_name"],
        slug=cafe_slug,
        owner_name=payload["owner_name"],
        phone=payload.get("phone"),
        email=payload.get("cafe_email") or payload["email"],
        address=payload.get("address"),
        cuisine=payload.get("cuisine"),
        logo_url=payload.get("logo_url"),
        currency=payload.get("currency", "INR"),
        tax_percent=payload.get("tax_percent", 5),
        food_court_id=resolved_fc_id,
        outlet_type=resolved_outlet_type,
        token_prefix=resolved_prefix,
        online_incentive_type=payload.get("online_incentive_type") or "none",
        online_incentive_value=payload.get("online_incentive_value") or 0,
        online_incentive_cap=payload.get("online_incentive_cap"),
        prioritise_paid_orders=True
        if payload.get("prioritise_paid_orders") is None
        else payload["prioritise_paid_orders"],
        is_active=True,
        is_open=True,
        status=payload.get("status", "active"),
        approved_at=_utcnow() if payload.get("status", "active") == "active" else None,
        approved_by=g.current_user.user_id,
    )
    db.session.add(cafe)
    db.session.flush()

    owner = User(
        cafe_id=cafe.cafe_id,
        name=payload["owner_name"],
        email=payload["email"],
        role="owner",
        is_active=True,
    )
    owner.set_password(payload["password"])
    db.session.add(owner)
    db.session.flush()

    if payload.get("plan_id"):
        plan = Plan.query.filter_by(plan_id=payload["plan_id"]).first()
        if plan is None:
            raise NotFoundError("Plan not found")
        assign_subscription(
            cafe=cafe,
            plan=plan,
            start_as_trial=plan.trial_days > 0,
            generate_invoice_flag=False,
        )

    record_audit_log(
        actor=g.current_user,
        action="create_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
        details={"name": cafe.name, "owner_email": owner.email},
    )
    db.session.commit()
    return {"cafe": cafe.to_dict(), "owner": owner.to_dict()}, 201


@super_admin_bp.patch("/cafes/<int:cafe_id>")
@platform_role_required("super_admin")
def update_platform_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    payload = sa_cafe_update_schema.load(get_json_body())

    if "slug" in payload:
        normalized = slugify(payload["slug"])
        dup = Cafe.query.filter(Cafe.slug == normalized, Cafe.cafe_id != cafe_id).first()
        if dup is not None:
            raise ConflictError(f"Slug '{normalized}' is already taken")
        cafe.slug = normalized

    for field in (
        "name",
        "owner_name",
        "phone",
        "email",
        "address",
        "cuisine",
        "logo_url",
        "currency",
        "tax_percent",
        "is_active",
        "is_open",
        "block_customer_orders",
        "food_court_id",
        "outlet_type",
        "token_prefix",
        "online_incentive_type",
        "online_incentive_value",
        "online_incentive_cap",
        "prioritise_paid_orders",
        "feature_overrides",
    ):
        if field in payload:
            setattr(cafe, field, payload[field])

    record_audit_log(
        actor=g.current_user,
        action="update_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
        details={"fields": list(payload.keys())},
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/approve")
@platform_role_required("super_admin", "support_admin")
def approve_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    cafe.status = "active"
    cafe.is_active = True
    cafe.approved_at = _utcnow()
    cafe.approved_by = g.current_user.user_id
    record_audit_log(
        actor=g.current_user,
        action="approve_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/reject")
@platform_role_required("super_admin", "support_admin")
def reject_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    raw = request.get_json(silent=True) or {}
    cafe.status = "rejected"
    cafe.is_active = False
    cafe.suspension_reason = raw.get("reason") if isinstance(raw, dict) else None
    revoke_cafe_tokens(cafe.cafe_id)
    record_audit_log(
        actor=g.current_user,
        action="reject_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
        details={"reason": cafe.suspension_reason},
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/suspend")
@platform_role_required("super_admin", "support_admin")
def suspend_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    raw = request.get_json(silent=True) or {}
    payload = sa_cafe_suspend_schema.load(raw) if isinstance(raw, dict) else {}

    cafe.status = "suspended"
    cafe.suspended_at = _utcnow()
    cafe.suspension_reason = payload.get("reason") or "Suspended by platform administrator"
    cafe.block_customer_orders = bool(payload.get("block_customer_orders", False))
    revoked_users = revoke_cafe_tokens(cafe.cafe_id)

    record_audit_log(
        actor=g.current_user,
        action="suspend_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
        details={
            "reason": cafe.suspension_reason,
            "block_customer_orders": cafe.block_customer_orders,
            "revoked_users": revoked_users,
        },
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/reactivate")
@platform_role_required("super_admin", "support_admin")
def reactivate_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    cafe.status = "active"
    cafe.is_active = True
    cafe.block_customer_orders = False
    cafe.suspended_at = None
    cafe.suspension_reason = None
    record_audit_log(
        actor=g.current_user,
        action="reactivate_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.delete("/cafes/<int:cafe_id>")
@platform_role_required("super_admin")
def soft_delete_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    raw = request.get_json(silent=True) or {}
    payload = sa_cafe_soft_delete_schema.load(raw) if isinstance(raw, dict) else {"retention_days": 30}
    retention_days = payload.get("retention_days", 30)

    now = _utcnow()
    cafe.status = "deleted"
    cafe.is_active = False
    cafe.deleted_at = now
    cafe.retention_until = now + timedelta(days=retention_days)
    revoke_cafe_tokens(cafe.cafe_id)

    record_audit_log(
        actor=g.current_user,
        action="soft_delete_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
        details={"retention_days": retention_days, "retention_until": cafe.retention_until.isoformat()},
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/restore")
@platform_role_required("super_admin")
def restore_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    cafe.status = "active"
    cafe.is_active = True
    cafe.deleted_at = None
    cafe.retention_until = None
    record_audit_log(
        actor=g.current_user,
        action="restore_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
    )
    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/reset-owner-password")
@platform_role_required("super_admin", "support_admin")
def reset_cafe_owner_password(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    payload = reset_password_schema.load(get_json_body())

    owner = (
        User.query.filter_by(cafe_id=cafe_id, role="owner")
        .order_by(User.user_id.asc())
        .first()
    )
    if owner is None:
        raise NotFoundError("No owner account found for this cafe")

    owner.set_password(payload["new_password"])
    revoke_user_tokens(owner)
    record_audit_log(
        actor=g.current_user,
        action="reset_owner_password",
        cafe_id=cafe.cafe_id,
        target_type="user",
        target_id=owner.user_id,
        details={"owner_email": owner.email},
    )
    db.session.commit()
    return {"message": f"Password reset for {owner.email}"}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/force-logout")
@platform_role_required("super_admin", "support_admin")
def force_logout_cafe(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    revoked_count = revoke_cafe_tokens(cafe.cafe_id)
    record_audit_log(
        actor=g.current_user,
        action="force_logout_cafe",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
        details={"revoked_users": revoked_count},
    )
    db.session.commit()
    return {"message": f"Forced logout for {revoked_count} user(s) in {cafe.name}"}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/impersonate")
@platform_role_required("super_admin", "support_admin")
def impersonate_cafe_owner(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    if not cafe.is_active or cafe.status in ("deleted", "suspended", "rejected"):
        raise ConflictError(f"Cannot impersonate owner while cafe status is '{cafe.status}'")

    owner = (
        User.query.filter_by(cafe_id=cafe_id, role="owner", is_active=True)
        .order_by(User.user_id.asc())
        .first()
    )
    if owner is None:
        raise NotFoundError("No active owner account found for this cafe")

    impersonation_ttl = timedelta(minutes=30)
    token = issue_user_token(
        owner,
        extra_claims={
            "impersonated_by": g.current_user.user_id,
            "is_impersonation": True,
        },
        expires_delta=impersonation_ttl,
    )
    record_audit_log(
        actor=g.current_user,
        action="impersonate_owner",
        cafe_id=cafe.cafe_id,
        target_type="user",
        target_id=owner.user_id,
        details={"owner_email": owner.email, "impersonator_role": g.current_platform_role},
    )
    db.session.commit()

    return {
        "access_token": token,
        "token_type": "Bearer",
        "user": owner.to_dict(),
        "cafe": cafe.to_dict(),
        "impersonated": True,
        "impersonated_by": g.current_user.user_id,
        "expires_in_seconds": int(impersonation_ttl.total_seconds()),
    }, 200


@super_admin_bp.get("/cafes/<int:cafe_id>/export")
@platform_role_required("super_admin", "support_admin")
def export_cafe_data(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    bundle = export_cafe_data_bundle(cafe)
    record_audit_log(
        actor=g.current_user,
        action="export_cafe_data",
        cafe_id=cafe.cafe_id,
        target_type="cafe",
        target_id=cafe.cafe_id,
    )
    db.session.commit()
    return {"export": bundle}, 200


# ---------------------------------------------------------------------------
# 2. Food Courts Administration
# ---------------------------------------------------------------------------
@super_admin_bp.get("/food-courts")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_platform_food_courts():
    food_courts = FoodCourt.query.order_by(FoodCourt.food_court_id.desc()).all()
    results = []
    for fc in food_courts:
        d = fc.to_dict(include_stalls=True)
        d["managers"] = [
            u.to_dict()
            for u in User.query.filter_by(food_court_id=fc.food_court_id, role="food_court_manager").all()
        ]
        results.append(d)
    return {"food_courts": results, "total": len(results)}, 200


@super_admin_bp.post("/food-courts")
@platform_role_required("super_admin")
def create_platform_food_court():
    payload = fc_create_schema.load(get_json_body())
    requested_slug = payload.get("slug")
    if requested_slug:
        fc_slug = slugify(requested_slug)
        if FoodCourt.query.filter_by(slug=fc_slug).first() is not None:
            raise ConflictError(f"Food court slug '{fc_slug}' is already taken")
    else:
        fc_slug = generate_unique_slug(
            payload["name"],
            lambda c: FoodCourt.query.filter_by(slug=c).first() is not None,
        )

    fc = FoodCourt(
        name=payload["name"],
        slug=fc_slug,
        address=payload.get("address"),
        logo_url=payload.get("logo_url"),
        contact_phone=payload.get("contact_phone"),
        contact_email=payload.get("contact_email"),
        is_active=payload.get("is_active", True),
    )
    db.session.add(fc)
    db.session.flush()
    record_audit_log(
        actor=g.current_user,
        action="create_food_court",
        target_type="food_court",
        target_id=fc.food_court_id,
        details={"name": fc.name},
    )
    db.session.commit()
    return {"food_court": fc.to_dict(include_stalls=True)}, 201


@super_admin_bp.get("/food-courts/<int:fc_id>")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def get_platform_food_court(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    managers = User.query.filter_by(
        food_court_id=fc.food_court_id, role="food_court_manager"
    ).all()
    stalls = Cafe.query.filter(Cafe.food_court_id == fc.food_court_id, Cafe.status != "deleted").all()
    return {
        "food_court": fc.to_dict(include_stalls=False),
        "stalls": [s.to_dict() for s in stalls],
        "managers": [m.to_dict() for m in managers],
        "report": build_food_court_reports(fc.food_court_id, days=30),
    }, 200


@super_admin_bp.patch("/food-courts/<int:fc_id>")
@platform_role_required("super_admin")
def update_platform_food_court(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    payload = fc_update_schema.load(get_json_body())

    if "slug" in payload:
        normalized = slugify(payload["slug"])
        dup = FoodCourt.query.filter(
            FoodCourt.slug == normalized, FoodCourt.food_court_id != fc_id
        ).first()
        if dup is not None:
            raise ConflictError(f"Food court slug '{normalized}' is already taken")
        fc.slug = normalized

    for field in ("name", "address", "logo_url", "contact_phone", "contact_email", "is_active"):
        if field in payload:
            setattr(fc, field, payload[field])

    record_audit_log(
        actor=g.current_user,
        action="update_food_court",
        target_type="food_court",
        target_id=fc.food_court_id,
    )
    db.session.commit()
    return {"food_court": fc.to_dict(include_stalls=True)}, 200


@super_admin_bp.delete("/food-courts/<int:fc_id>")
@platform_role_required("super_admin")
def delete_platform_food_court(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    fc.is_active = False
    record_audit_log(
        actor=g.current_user,
        action="deactivate_food_court",
        target_type="food_court",
        target_id=fc.food_court_id,
    )
    db.session.commit()
    return {"message": "Food court deactivated"}, 200


@super_admin_bp.post("/food-courts/<int:fc_id>/stalls")
@platform_role_required("super_admin")
def add_food_court_stall(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    payload = fc_stall_assign_schema.load(get_json_body())
    cafe = Cafe.query.filter_by(cafe_id=payload["cafe_id"]).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    if cafe.food_court_id is not None and cafe.food_court_id != fc.food_court_id:
        raise ConflictError("Cafe is already assigned to another food court")

    cafe.food_court_id = fc.food_court_id
    cafe.outlet_type = "stall"
    if payload.get("token_prefix"):
        cafe.token_prefix = payload["token_prefix"].strip().upper()
    if payload.get("cuisine") is not None:
        cafe.cuisine = payload["cuisine"]
    if payload.get("logo_url") is not None:
        cafe.logo_url = payload["logo_url"]
    if "is_open" in payload:
        cafe.is_open = payload["is_open"]

    record_audit_log(
        actor=g.current_user,
        action="assign_food_court_stall",
        cafe_id=cafe.cafe_id,
        target_type="food_court",
        target_id=fc.food_court_id,
    )
    db.session.commit()
    return {"stall": cafe.to_dict()}, 201


@super_admin_bp.get("/cafes/<int:cafe_id>/qr/png")
@platform_role_required("super_admin", "support_admin", "billing_admin")
def download_platform_cafe_qr_png(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe or stall not found")
    base = _frontend_base_url()
    qr_url = (
        build_stall_qr_url(base, cafe.cafe_id)
        if cafe.is_stall
        else build_cafe_qr_url(base, cafe.cafe_id)
    )
    png_bytes = generate_qr_png_bytes(qr_url)
    prefix = "stall" if cafe.is_stall else "cafe"
    return Response(
        png_bytes,
        mimetype="image/png",
        headers={
            "Content-Disposition": f'attachment; filename="{prefix}-{cafe.cafe_id}-qr.png"',
            "Cache-Control": "no-store",
        },
    )


@super_admin_bp.delete("/food-courts/<int:fc_id>/stalls/<int:cafe_id>")
@platform_role_required("super_admin")
def remove_food_court_stall(fc_id: int, cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id, food_court_id=fc_id).first()
    if cafe is None:
        raise NotFoundError("Stall not found in this food court")
    cafe.food_court_id = None
    cafe.outlet_type = "cafe"
    record_audit_log(
        actor=g.current_user,
        action="remove_food_court_stall",
        cafe_id=cafe.cafe_id,
        target_type="food_court",
        target_id=fc_id,
    )
    db.session.commit()
    return {"message": "Stall removed from food court"}, 200


@super_admin_bp.post("/food-courts/<int:fc_id>/managers")
@platform_role_required("super_admin")
def assign_food_court_manager(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    payload = fc_manager_assign_schema.load(get_json_body())

    if payload.get("user_id"):
        user = User.query.filter_by(user_id=payload["user_id"]).first()
        if user is None:
            raise NotFoundError("User not found")
        if user.role != "food_court_manager":
            raise BadRequestError("Target user must have role 'food_court_manager'")
        user.food_court_id = fc.food_court_id
    else:
        if not payload.get("email") or not payload.get("name") or not payload.get("password"):
            raise BadRequestError("Provide user_id OR name, email, and password to create manager")
        if User.query.filter_by(email=payload["email"]).first() is not None:
            raise ConflictError("A user with this email already exists")
        user = User(
            cafe_id=None,
            food_court_id=fc.food_court_id,
            name=payload["name"],
            email=payload["email"],
            role="food_court_manager",
            is_active=True,
        )
        user.set_password(payload["password"])
        db.session.add(user)
        db.session.flush()

    record_audit_log(
        actor=g.current_user,
        action="assign_food_court_manager",
        target_type="food_court",
        target_id=fc.food_court_id,
        details={"manager_user_id": user.user_id, "email": user.email},
    )
    db.session.commit()
    return {"manager": user.to_dict()}, 201


@super_admin_bp.get("/food-courts/<int:fc_id>/reports")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def get_platform_food_court_reports(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    days = parse_optional_int(request.args.get("days"), "days") or 30
    return {
        "report": build_food_court_reports(
            fc_id,
            date_from=request.args.get("date_from"),
            date_to=request.args.get("date_to"),
            days=days,
        )
    }, 200


@super_admin_bp.get("/food-courts/<int:fc_id>/tables")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_sa_food_court_tables(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    tables = FoodCourtTable.query.filter_by(food_court_id=fc_id).order_by(FoodCourtTable.table_id.asc()).all()
    frontend_url = _frontend_base_url()
    return {
        "tables": [t.to_dict(frontend_url) for t in tables],
        "frontend_url": frontend_url,
        "total": len(tables),
    }, 200


@super_admin_bp.post("/food-courts/<int:fc_id>/tables")
@platform_role_required("super_admin")
def create_sa_food_court_table(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    payload = table_create_schema.load(get_json_body())
    if FoodCourtTable.query.filter_by(food_court_id=fc_id, table_no=payload["table_no"]).first():
        raise ConflictError(f"Table '{payload['table_no']}' already exists")
    table = FoodCourtTable(
        food_court_id=fc_id,
        table_no=payload["table_no"],
        label=payload.get("label"),
        is_active=payload.get("is_active", True),
    )
    db.session.add(table)
    db.session.commit()
    return {"table": table.to_dict(_frontend_base_url())}, 201


@super_admin_bp.post("/food-courts/<int:fc_id>/tables/bulk")
@platform_role_required("super_admin")
def bulk_sa_food_court_tables(fc_id: int):
    fc = FoodCourt.query.filter_by(food_court_id=fc_id).first()
    if fc is None:
        raise NotFoundError("Food court not found")
    payload = table_bulk_schema.load(get_json_body())
    existing_nos = {
        r.table_no for r in FoodCourtTable.query.filter_by(food_court_id=fc_id).all()
    }
    created = []
    skipped = []
    prefix = payload.get("prefix") or ""
    for num in range(payload["start_no"], payload["end_no"] + 1):
        t_no = f"{prefix}{num}"
        if t_no in existing_nos:
            skipped.append(t_no)
            continue
        t = FoodCourtTable(
            food_court_id=fc_id,
            table_no=t_no,
            label=f"Table {t_no}",
            is_active=True,
        )
        db.session.add(t)
        created.append(t)
    db.session.commit()
    frontend_url = _frontend_base_url()
    return {
        "tables": [t.to_dict(frontend_url) for t in created],
        "created_count": len(created),
        "skipped": skipped,
        "frontend_url": frontend_url,
    }, 201


@super_admin_bp.patch("/food-courts/<int:fc_id>/tables/<int:table_id>")
@platform_role_required("super_admin")
def update_sa_food_court_table(fc_id: int, table_id: int):
    payload = table_update_schema.load(get_json_body())
    table = FoodCourtTable.query.filter_by(food_court_id=fc_id, table_id=table_id).first()
    if table is None:
        raise NotFoundError("Table not found")
    for field in ("table_no", "label", "is_active"):
        if field in payload:
            setattr(table, field, payload[field])
    db.session.commit()
    return {"table": table.to_dict(_frontend_base_url())}, 200


@super_admin_bp.delete("/food-courts/<int:fc_id>/tables/<int:table_id>")
@platform_role_required("super_admin")
def delete_sa_food_court_table(fc_id: int, table_id: int):
    table = FoodCourtTable.query.filter_by(food_court_id=fc_id, table_id=table_id).first()
    if table is None:
        raise NotFoundError("Table not found")
    db.session.delete(table)
    db.session.commit()
    return {"message": "Table deleted"}, 200


# ---------------------------------------------------------------------------
# 3. Plans, Subscriptions, Coupons & GST Invoices
# ---------------------------------------------------------------------------
@super_admin_bp.get("/plans")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_plans():
    plans = Plan.query.order_by(Plan.price_monthly.asc(), Plan.plan_id.asc()).all()
    return {"plans": [p.to_dict() for p in plans]}, 200


@super_admin_bp.post("/plans")
@platform_role_required("super_admin", "billing_admin")
def create_plan():
    payload = plan_create_schema.load(get_json_body())
    if Plan.query.filter(func.lower(Plan.name) == payload["name"].strip().lower()).first():
        raise ConflictError(f"Plan '{payload['name']}' already exists")
    plan_slug = slugify(payload.get("slug") or payload["name"])
    if Plan.query.filter_by(slug=plan_slug).first():
        raise ConflictError(f"Plan slug '{plan_slug}' already exists")

    plan = Plan(
        name=payload["name"].strip(),
        slug=plan_slug,
        description=payload.get("description"),
        price_monthly=payload["price_monthly"],
        price_yearly=payload["price_yearly"],
        limits=payload.get("limits", {}),
        feature_flags=payload.get("feature_flags", {}),
        trial_days=payload.get("trial_days", 14),
        commission_percent=payload.get("commission_percent", 0),
        is_active=payload.get("is_active", True),
    )
    db.session.add(plan)
    db.session.flush()
    record_audit_log(
        actor=g.current_user,
        action="create_plan",
        target_type="plan",
        target_id=plan.plan_id,
        details={"name": plan.name},
    )
    db.session.commit()
    return {"plan": plan.to_dict()}, 201


@super_admin_bp.patch("/plans/<int:plan_id>")
@platform_role_required("super_admin", "billing_admin")
def update_plan(plan_id: int):
    plan = Plan.query.filter_by(plan_id=plan_id).first()
    if plan is None:
        raise NotFoundError("Plan not found")
    payload = plan_update_schema.load(get_json_body())

    for field in (
        "name",
        "description",
        "price_monthly",
        "price_yearly",
        "limits",
        "feature_flags",
        "trial_days",
        "commission_percent",
        "is_active",
    ):
        if field in payload:
            setattr(plan, field, payload[field])
    if "slug" in payload:
        plan.slug = slugify(payload["slug"])

    record_audit_log(
        actor=g.current_user,
        action="update_plan",
        target_type="plan",
        target_id=plan.plan_id,
    )
    db.session.commit()
    return {"plan": plan.to_dict()}, 200


@super_admin_bp.delete("/plans/<int:plan_id>")
@platform_role_required("super_admin", "billing_admin")
def delete_plan(plan_id: int):
    plan = Plan.query.filter_by(plan_id=plan_id).first()
    if plan is None:
        raise NotFoundError("Plan not found")
    in_use = Subscription.query.filter_by(plan_id=plan_id).count()
    if in_use > 0:
        plan.is_active = False
        db.session.commit()
        return {"message": "Plan deactivated because existing subscriptions reference it"}, 200
    db.session.delete(plan)
    db.session.commit()
    return {"message": "Plan deleted"}, 200


@super_admin_bp.get("/subscriptions")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_subscriptions():
    limit, offset = parse_pagination(default_limit=25, max_limit=100)
    status = request.args.get("status")
    cafe_id = parse_optional_int(request.args.get("cafe_id"), "cafe_id")
    plan_id = parse_optional_int(request.args.get("plan_id"), "plan_id")

    query = Subscription.query
    if status:
        query = query.filter(Subscription.status == status.strip().lower())
    if cafe_id is not None:
        query = query.filter(Subscription.cafe_id == cafe_id)
    if plan_id is not None:
        query = query.filter(Subscription.plan_id == plan_id)

    total = query.count()
    subs = query.order_by(Subscription.subscription_id.desc()).limit(limit).offset(offset).all()
    return {
        "subscriptions": [s.to_dict(include_plan=True) for s in subs],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.post("/subscriptions/assign")
@platform_role_required("super_admin", "billing_admin")
def assign_cafe_subscription():
    payload = sub_assign_schema.load(get_json_body())
    cafe = Cafe.query.filter_by(cafe_id=payload["cafe_id"]).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    plan = Plan.query.filter_by(plan_id=payload["plan_id"]).first()
    if plan is None:
        raise NotFoundError("Plan not found")

    sub, invoice = assign_subscription(
        cafe=cafe,
        plan=plan,
        billing_cycle=payload["billing_cycle"],
        start_as_trial=payload["start_as_trial"],
        coupon_code=payload.get("coupon_code"),
        commission_percent=payload.get("commission_percent"),
        generate_invoice_flag=payload.get("generate_invoice", True),
        billing_gstin=payload.get("billing_gstin"),
    )
    record_audit_log(
        actor=g.current_user,
        action="assign_subscription",
        cafe_id=cafe.cafe_id,
        target_type="subscription",
        target_id=sub.subscription_id,
        details={"plan_id": plan.plan_id, "status": sub.status},
    )
    db.session.commit()
    return {
        "subscription": sub.to_dict(include_plan=True),
        "invoice": invoice.to_dict() if invoice else None,
    }, 201


@super_admin_bp.post("/subscriptions/<int:sub_id>/change-plan")
@platform_role_required("super_admin", "billing_admin")
def change_cafe_subscription_plan(sub_id: int):
    sub = Subscription.query.filter_by(subscription_id=sub_id).first()
    if sub is None:
        raise NotFoundError("Subscription not found")
    payload = sub_change_plan_schema.load(get_json_body())
    new_plan = Plan.query.filter_by(plan_id=payload["plan_id"]).first()
    if new_plan is None:
        raise NotFoundError("Plan not found")

    updated, invoice = change_subscription_plan(
        sub,
        new_plan=new_plan,
        billing_cycle=payload.get("billing_cycle"),
        coupon_code=payload.get("coupon_code"),
        commission_percent=payload.get("commission_percent"),
        generate_invoice_flag=payload.get("generate_invoice", True),
        effective=payload.get("effective", "auto"),
    )
    record_audit_log(
        actor=g.current_user,
        action="change_subscription_plan",
        cafe_id=sub.cafe_id,
        target_type="subscription",
        target_id=sub.subscription_id,
        details={"new_plan_id": new_plan.plan_id, "plan_name": new_plan.name},
    )
    db.session.commit()
    return {
        "subscription": updated.to_dict(include_plan=True),
        "invoice": invoice.to_dict() if invoice else None,
    }, 200


@super_admin_bp.post("/subscriptions/<int:sub_id>/extend")
@platform_role_required("super_admin", "billing_admin")
def extend_cafe_subscription(sub_id: int):
    sub = Subscription.query.filter_by(subscription_id=sub_id).first()
    if sub is None:
        raise NotFoundError("Subscription not found")
    payload = sub_extend_schema.load(get_json_body())
    updated = extend_subscription(sub, days=payload["days"])
    record_audit_log(
        actor=g.current_user,
        action="extend_subscription",
        cafe_id=sub.cafe_id,
        target_type="subscription",
        target_id=sub.subscription_id,
        details={"days": payload["days"]},
    )
    db.session.commit()
    return {"subscription": updated.to_dict(include_plan=True)}, 200


@super_admin_bp.post("/subscriptions/<int:sub_id>/mark-past-due")
@platform_role_required("super_admin", "billing_admin")
def mark_cafe_subscription_past_due(sub_id: int):
    sub = Subscription.query.filter_by(subscription_id=sub_id).first()
    if sub is None:
        raise NotFoundError("Subscription not found")
    raw = request.get_json(silent=True) or {}
    payload = sub_past_due_schema.load(raw) if isinstance(raw, dict) else {}
    updated, invoice = mark_subscription_past_due(
        sub,
        grace_days=payload.get("grace_days"),
        create_failed_invoice=payload.get("create_failed_invoice", True),
    )
    record_audit_log(
        actor=g.current_user,
        action="subscription_past_due",
        cafe_id=sub.cafe_id,
        target_type="subscription",
        target_id=sub.subscription_id,
        details={"grace_until": updated.grace_until.isoformat() if updated.grace_until else None},
    )
    db.session.commit()
    return {
        "subscription": updated.to_dict(include_plan=True),
        "invoice": invoice.to_dict() if invoice else None,
    }, 200


@super_admin_bp.post("/subscriptions/<int:sub_id>/cancel")
@platform_role_required("super_admin", "billing_admin")
def cancel_cafe_subscription(sub_id: int):
    sub = Subscription.query.filter_by(subscription_id=sub_id).first()
    if sub is None:
        raise NotFoundError("Subscription not found")
    raw = request.get_json(silent=True) or {}
    target_status = "expired" if (isinstance(raw, dict) and raw.get("expire")) else "cancelled"
    sub.status = target_status
    sub.cancelled_at = _utcnow()
    record_audit_log(
        actor=g.current_user,
        action="cancel_subscription",
        cafe_id=sub.cafe_id,
        target_type="subscription",
        target_id=sub.subscription_id,
        details={"status": target_status},
    )
    db.session.commit()
    return {"subscription": sub.to_dict(include_plan=True)}, 200


@super_admin_bp.get("/coupons")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_subscription_coupons():
    coupons = SubscriptionCoupon.query.order_by(SubscriptionCoupon.coupon_id.desc()).all()
    return {"coupons": [c.to_dict() for c in coupons]}, 200


@super_admin_bp.post("/coupons")
@platform_role_required("super_admin", "billing_admin")
def create_subscription_coupon():
    payload = coupon_create_schema.load(get_json_body())
    if SubscriptionCoupon.query.filter_by(code=payload["code"]).first():
        raise ConflictError(f"Coupon '{payload['code']}' already exists")
    coupon = SubscriptionCoupon(
        code=payload["code"],
        type=payload["type"],
        value=payload["value"],
        valid_from=payload.get("valid_from"),
        valid_to=payload.get("valid_to"),
        usage_limit=payload.get("usage_limit"),
        is_active=payload.get("is_active", True),
    )
    db.session.add(coupon)
    db.session.commit()
    return {"coupon": coupon.to_dict()}, 201


@super_admin_bp.patch("/coupons/<int:coupon_id>")
@platform_role_required("super_admin", "billing_admin")
def update_subscription_coupon(coupon_id: int):
    coupon = SubscriptionCoupon.query.filter_by(coupon_id=coupon_id).first()
    if coupon is None:
        raise NotFoundError("Coupon not found")
    payload = coupon_update_schema.load(get_json_body())
    for field in ("code", "type", "value", "valid_from", "valid_to", "usage_limit", "is_active"):
        if field in payload:
            setattr(coupon, field, payload[field])
    db.session.commit()
    return {"coupon": coupon.to_dict()}, 200


@super_admin_bp.delete("/coupons/<int:coupon_id>")
@platform_role_required("super_admin", "billing_admin")
def delete_subscription_coupon(coupon_id: int):
    coupon = SubscriptionCoupon.query.filter_by(coupon_id=coupon_id).first()
    if coupon is None:
        raise NotFoundError("Coupon not found")
    db.session.delete(coupon)
    db.session.commit()
    return {"message": "Coupon deleted"}, 200


@super_admin_bp.get("/invoices")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_invoices():
    limit, offset = parse_pagination(default_limit=25, max_limit=100)
    cafe_id = parse_optional_int(request.args.get("cafe_id"), "cafe_id")
    status = request.args.get("status")

    query = Invoice.query
    if cafe_id is not None:
        query = query.filter(Invoice.cafe_id == cafe_id)
    if status:
        query = query.filter(Invoice.status == status.strip().lower())

    total = query.count()
    invoices = query.order_by(Invoice.created_at.desc()).limit(limit).offset(offset).all()
    return {
        "invoices": [i.to_dict() for i in invoices],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.post("/invoices")
@platform_role_required("super_admin", "billing_admin")
def create_invoice():
    payload = invoice_create_schema.load(get_json_body())
    cafe = Cafe.query.filter_by(cafe_id=payload["cafe_id"]).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    sub = (
        Subscription.query.filter_by(subscription_id=payload["subscription_id"]).first()
        if payload.get("subscription_id")
        else None
    )
    plan = (
        Plan.query.filter_by(plan_id=payload["plan_id"]).first()
        if payload.get("plan_id")
        else (sub.plan if sub else None)
    )
    coupon = (
        SubscriptionCoupon.query.filter_by(code=payload["coupon_code"].strip().upper()).first()
        if payload.get("coupon_code")
        else None
    )
    invoice = create_gst_invoice(
        cafe=cafe,
        subscription=sub,
        plan=plan,
        base_amount=payload["subtotal"],
        coupon=coupon,
        status=payload.get("status", "pending"),
        gst_percent=payload.get("gst_percent"),
        billing_gstin=payload.get("billing_gstin"),
        notes=payload.get("notes"),
    )
    db.session.flush()
    record_audit_log(
        actor=g.current_user,
        action="create_invoice",
        cafe_id=cafe.cafe_id,
        target_type="invoice",
        target_id=invoice.invoice_id,
        details={"invoice_number": invoice.invoice_number, "total": float(invoice.total_amount)},
    )
    db.session.commit()
    return {"invoice": invoice.to_dict()}, 201


@super_admin_bp.patch("/invoices/<int:invoice_id>")
@platform_role_required("super_admin", "billing_admin")
def update_invoice_status(invoice_id: int):
    invoice = Invoice.query.filter_by(invoice_id=invoice_id).first()
    if invoice is None:
        raise NotFoundError("Invoice not found")
    payload = invoice_update_schema.load(get_json_body())
    target_status = payload["status"]
    if target_status == "paid":
        mark_invoice_paid(invoice, notes=payload.get("notes"), commit=False)
    else:
        invoice.status = target_status
        if "notes" in payload:
            invoice.notes = payload["notes"]
        if target_status == "void":
            release_invoice_commission_orders(invoice.invoice_id)
    record_audit_log(
        actor=g.current_user,
        action="update_invoice",
        cafe_id=invoice.cafe_id,
        target_type="invoice",
        target_id=invoice.invoice_id,
        details={"status": invoice.status},
    )
    db.session.commit()
    return {"invoice": invoice.to_dict()}, 200


# ---------------------------------------------------------------------------
# 4. Platform Analytics
# ---------------------------------------------------------------------------
@super_admin_bp.get("/analytics")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def get_platform_analytics():
    return {"analytics": build_platform_analytics()}, 200


# ---------------------------------------------------------------------------
# 5. Users, Security, Audit Logs, Login History & Sessions
# ---------------------------------------------------------------------------
@super_admin_bp.get("/users")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_platform_users():
    limit, offset = parse_pagination(default_limit=25, max_limit=100)
    role_filter = request.args.get("role")
    cafe_id = parse_optional_int(request.args.get("cafe_id"), "cafe_id")
    search = request.args.get("search")

    query = User.query
    if role_filter:
        query = query.filter(User.role == role_filter.strip().lower())
    if cafe_id is not None:
        query = query.filter(User.cafe_id == cafe_id)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(or_(User.name.ilike(pattern), User.email.ilike(pattern)))

    total = query.count()
    users = query.order_by(User.user_id.desc()).limit(limit).offset(offset).all()
    results = []
    for u in users:
        d = u.to_dict()
        d["cafe_name"] = u.cafe.name if u.cafe else None
        d["food_court_name"] = u.food_court.name if u.food_court else None
        results.append(d)

    return {
        "users": results,
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.post("/platform-admins")
@platform_role_required("super_admin")
def create_platform_admin():
    payload = platform_admin_create_schema.load(get_json_body())
    if User.query.filter_by(email=payload["email"]).first() is not None:
        raise ConflictError("An account with this email already exists")

    admin_user = User(
        cafe_id=None,
        food_court_id=None,
        name=payload["name"].strip(),
        email=payload["email"],
        role="admin",
        platform_role=payload["platform_role"],
        is_active=payload.get("is_active", True),
    )
    admin_user.set_password(payload["password"])
    db.session.add(admin_user)
    db.session.flush()

    record_audit_log(
        actor=g.current_user,
        action="create_platform_admin",
        target_type="user",
        target_id=admin_user.user_id,
        details={"email": admin_user.email, "platform_role": admin_user.platform_role},
    )
    db.session.commit()
    return {"user": admin_user.to_dict()}, 201


@super_admin_bp.patch("/users/<int:user_id>")
@platform_role_required("super_admin")
def update_platform_user(user_id: int):
    user = User.query.filter_by(user_id=user_id).first()
    if user is None:
        raise NotFoundError("User not found")
    payload = platform_user_update_schema.load(get_json_body())

    if user.user_id == g.current_user.user_id and payload.get("is_active") is False:
        raise ConflictError("Cannot deactivate your own admin account")

    for field in ("name", "is_active"):
        if field in payload:
            setattr(user, field, payload[field])
    if "platform_role" in payload and user.role == "admin":
        user.platform_role = payload["platform_role"]

    if payload.get("is_active") is False:
        revoke_user_tokens(user)

    record_audit_log(
        actor=g.current_user,
        action="update_platform_user",
        cafe_id=user.cafe_id,
        target_type="user",
        target_id=user.user_id,
        details={"fields": list(payload.keys())},
    )
    db.session.commit()
    return {"user": user.to_dict()}, 200


@super_admin_bp.post("/users/<int:user_id>/reset-password")
@platform_role_required("super_admin", "support_admin")
def reset_platform_user_password(user_id: int):
    user = User.query.filter_by(user_id=user_id).first()
    if user is None:
        raise NotFoundError("User not found")
    if user.role == "admin" and g.current_platform_role != "super_admin":
        raise ForbiddenError("Only super_admin can reset platform admin passwords")
    payload = reset_password_schema.load(get_json_body())
    user.set_password(payload["new_password"])
    revoke_user_tokens(user)
    record_audit_log(
        actor=g.current_user,
        action="reset_user_password",
        cafe_id=user.cafe_id,
        target_type="user",
        target_id=user.user_id,
        details={"email": user.email},
    )
    db.session.commit()
    return {"message": f"Password reset for {user.email}"}, 200


@super_admin_bp.post("/users/<int:user_id>/force-logout")
@platform_role_required("super_admin", "support_admin")
def force_logout_user(user_id: int):
    user = User.query.filter_by(user_id=user_id).first()
    if user is None:
        raise NotFoundError("User not found")
    revoke_user_tokens(user)
    record_audit_log(
        actor=g.current_user,
        action="force_logout_user",
        cafe_id=user.cafe_id,
        target_type="user",
        target_id=user.user_id,
    )
    db.session.commit()
    return {"message": f"All active sessions revoked for {user.email}"}, 200


@super_admin_bp.get("/audit-logs")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_audit_logs():
    limit, offset = parse_pagination(default_limit=30, max_limit=100)
    action = request.args.get("action")
    cafe_id = parse_optional_int(request.args.get("cafe_id"), "cafe_id")
    actor_id = parse_optional_int(request.args.get("actor_id"), "actor_id")

    query = AuditLog.query
    if action:
        query = query.filter(AuditLog.action.ilike(f"%{action.strip()}%"))
    if cafe_id is not None:
        query = query.filter(AuditLog.cafe_id == cafe_id)
    if actor_id is not None:
        query = query.filter(AuditLog.actor_id == actor_id)

    total = query.count()
    logs = query.order_by(AuditLog.created_at.desc(), AuditLog.log_id.desc()).limit(limit).offset(offset).all()
    return {
        "audit_logs": [l.to_dict() for l in logs],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.get("/login-history")
@platform_role_required("super_admin", "support_admin")
def list_login_history():
    limit, offset = parse_pagination(default_limit=30, max_limit=100)
    email = request.args.get("email")
    success = parse_optional_bool(request.args.get("success"), "success")

    query = LoginHistory.query
    if email:
        query = query.filter(LoginHistory.email.ilike(f"%{email.strip()}%"))
    if success is not None:
        query = query.filter(LoginHistory.success.is_(success))

    total = query.count()
    items = (
        query.order_by(LoginHistory.created_at.desc(), LoginHistory.history_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "login_history": [h.to_dict() for h in items],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.get("/sessions")
@platform_role_required("super_admin", "support_admin")
def list_user_sessions():
    limit, offset = parse_pagination(default_limit=30, max_limit=100)
    user_id = parse_optional_int(request.args.get("user_id"), "user_id")
    is_revoked = parse_optional_bool(request.args.get("is_revoked"), "is_revoked")

    query = UserSession.query
    if user_id is not None:
        query = query.filter(UserSession.user_id == user_id)
    if is_revoked is not None:
        query = query.filter(UserSession.is_revoked.is_(is_revoked))

    total = query.count()
    sessions = (
        query.order_by(UserSession.created_at.desc(), UserSession.session_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "sessions": [s.to_dict() for s in sessions],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.post("/sessions/<int:session_id>/revoke")
@platform_role_required("super_admin", "support_admin")
def revoke_user_session(session_id: int):
    session = UserSession.query.filter_by(session_id=session_id).first()
    if session is None:
        raise NotFoundError("Session not found")
    session.is_revoked = True
    session.revoked_at = _utcnow()
    record_audit_log(
        actor=g.current_user,
        action="revoke_session",
        cafe_id=session.user.cafe_id if session.user else None,
        target_type="user_session",
        target_id=session.session_id,
    )
    db.session.commit()
    return {"session": session.to_dict()}, 200


# ---------------------------------------------------------------------------
# 6. System: Announcements, Tickets, Cafe Notes & Settings
# ---------------------------------------------------------------------------
@super_admin_bp.get("/announcements")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_announcements():
    rows = Announcement.query.order_by(Announcement.created_at.desc()).all()
    return {"announcements": [a.to_dict() for a in rows]}, 200


@super_admin_bp.post("/announcements")
@platform_role_required("super_admin")
def create_announcement():
    payload = announcement_create_schema.load(get_json_body())
    ann = Announcement(
        title=payload["title"],
        message=payload["message"],
        severity=payload.get("severity", "info"),
        target_audience=payload.get("target_audience", "all"),
        is_active=payload.get("is_active", True),
        starts_at=payload.get("starts_at"),
        ends_at=payload.get("ends_at"),
        created_by=g.current_user.user_id,
    )
    db.session.add(ann)
    db.session.commit()
    return {"announcement": ann.to_dict()}, 201


@super_admin_bp.patch("/announcements/<int:announcement_id>")
@platform_role_required("super_admin")
def update_announcement(announcement_id: int):
    ann = Announcement.query.filter_by(announcement_id=announcement_id).first()
    if ann is None:
        raise NotFoundError("Announcement not found")
    payload = announcement_update_schema.load(get_json_body())
    for field in ("title", "message", "severity", "target_audience", "is_active", "starts_at", "ends_at"):
        if field in payload:
            setattr(ann, field, payload[field])
    db.session.commit()
    return {"announcement": ann.to_dict()}, 200


@super_admin_bp.delete("/announcements/<int:announcement_id>")
@platform_role_required("super_admin")
def delete_announcement(announcement_id: int):
    ann = Announcement.query.filter_by(announcement_id=announcement_id).first()
    if ann is None:
        raise NotFoundError("Announcement not found")
    db.session.delete(ann)
    db.session.commit()
    return {"message": "Announcement deleted"}, 200


@super_admin_bp.get("/tickets")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def list_support_tickets():
    limit, offset = parse_pagination(default_limit=25, max_limit=100)
    status = request.args.get("status")
    cafe_id = parse_optional_int(request.args.get("cafe_id"), "cafe_id")
    query = SupportTicket.query
    if status:
        query = query.filter(SupportTicket.status == status.strip().lower())
    if cafe_id is not None:
        query = query.filter(SupportTicket.cafe_id == cafe_id)
    total = query.count()
    rows = query.order_by(SupportTicket.created_at.desc()).limit(limit).offset(offset).all()
    return {
        "tickets": [t.to_dict() for t in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@super_admin_bp.post("/tickets")
@platform_role_required("super_admin", "support_admin")
def create_support_ticket():
    payload = ticket_create_schema.load(get_json_body())
    ticket = SupportTicket(
        cafe_id=payload.get("cafe_id"),
        food_court_id=payload.get("food_court_id"),
        created_by_user_id=g.current_user.user_id,
        subject=payload["subject"],
        description=payload["description"],
        priority=payload.get("priority", "medium"),
        status="open",
    )
    db.session.add(ticket)
    db.session.commit()
    return {"ticket": ticket.to_dict()}, 201


@super_admin_bp.patch("/tickets/<int:ticket_id>")
@platform_role_required("super_admin", "support_admin")
def update_support_ticket(ticket_id: int):
    ticket = SupportTicket.query.filter_by(ticket_id=ticket_id).first()
    if ticket is None:
        raise NotFoundError("Support ticket not found")
    payload = ticket_update_schema.load(get_json_body())
    for field in ("status", "priority", "assigned_to_user_id", "resolution_notes"):
        if field in payload:
            setattr(ticket, field, payload[field])
    db.session.commit()
    return {"ticket": ticket.to_dict()}, 200


@super_admin_bp.get("/cafes/<int:cafe_id>/notes")
@platform_role_required("super_admin", "support_admin")
def list_cafe_notes(cafe_id: int):
    notes = CafeNote.query.filter_by(cafe_id=cafe_id).order_by(CafeNote.created_at.desc()).all()
    return {"notes": [n.to_dict() for n in notes]}, 200


@super_admin_bp.post("/cafes/<int:cafe_id>/notes")
@platform_role_required("super_admin", "support_admin")
def create_cafe_note(cafe_id: int):
    cafe = Cafe.query.filter_by(cafe_id=cafe_id).first()
    if cafe is None:
        raise NotFoundError("Cafe not found")
    payload = cafe_note_create_schema.load(get_json_body())
    note = CafeNote(
        cafe_id=cafe_id,
        author_id=g.current_user.user_id,
        content=payload["content"],
        is_internal=payload.get("is_internal", True),
    )
    db.session.add(note)
    db.session.commit()
    return {"note": note.to_dict()}, 201


@super_admin_bp.delete("/cafes/<int:cafe_id>/notes/<int:note_id>")
@platform_role_required("super_admin", "support_admin")
def delete_cafe_note(cafe_id: int, note_id: int):
    note = CafeNote.query.filter_by(cafe_id=cafe_id, note_id=note_id).first()
    if note is None:
        raise NotFoundError("Note not found")
    db.session.delete(note)
    db.session.commit()
    return {"message": "Note deleted"}, 200


@super_admin_bp.get("/settings")
@platform_role_required("super_admin", "billing_admin", "support_admin")
def get_settings():
    return {"settings": get_platform_settings_dict()}, 200


@super_admin_bp.patch("/settings")
@platform_role_required("super_admin")
def patch_settings():
    payload = platform_settings_update_schema.load(get_json_body())
    updated = update_platform_settings(payload["settings"], g.current_user.user_id)
    record_audit_log(
        actor=g.current_user,
        action="update_platform_settings",
        target_type="platform_settings",
        details={"keys": list(payload["settings"].keys())},
    )
    db.session.commit()
    return {"settings": updated}, 200

