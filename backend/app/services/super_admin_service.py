from datetime import datetime, timezone
from decimal import Decimal

from flask import current_app, request
from sqlalchemy import func, inspect as sa_inspect
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.extensions import db
from app.models.addon import AddonGroup
from app.models.cafe import Cafe
from app.models.cafe_table import CafeTable
from app.models.category import Category
from app.models.discount import Discount
from app.models.menu_item import MenuItem
from app.models.order import Order
from app.models.platform import (
    AuditLog,
    Invoice,
    Plan,
    PlatformSetting,
    Subscription,
    UserSession,
)
from app.models.user import User
from app.utils.helpers import quantize_money


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _client_ip() -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (request.remote_addr or "")[:64] or None


def record_audit_log(
    *,
    actor: User | None,
    action: str,
    cafe_id: int | None = None,
    target_type: str | None = None,
    target_id: int | None = None,
    details: dict | None = None,
) -> AuditLog:
    log = AuditLog(
        actor_id=actor.user_id if actor else None,
        actor_email=actor.email if actor else None,
        action=action,
        cafe_id=cafe_id,
        target_type=target_type,
        target_id=target_id,
        details=details or {},
        ip_address=_client_ip(),
    )
    db.session.add(log)
    return log


def revoke_user_tokens(user: User) -> None:
    user.token_version = (user.token_version or 1) + 1
    UserSession.query.filter_by(user_id=user.user_id, is_revoked=False).update(
        {"is_revoked": True, "revoked_at": utcnow()},
        synchronize_session=False,
    )


def revoke_cafe_tokens(cafe_id: int) -> int:
    users = User.query.filter_by(cafe_id=cafe_id).all()
    for user in users:
        revoke_user_tokens(user)
    return len(users)


def get_platform_settings_dict() -> dict:
    defaults = {
        "default_tax_percent": {"value": 5.0},
        "default_gst_percent": {"value": 18.0},
        "require_cafe_approval": {"enabled": False},
        "soft_delete_retention_days": {"days": 30},
        "grace_period_days": {"days": 7},
        "support_contact": {"email": "support@cafeautomation.local", "phone": "+91-8000000000"},
        "email_templates": {
            "welcome": "Welcome {{cafe_name}}! Your QR ordering portal is live.",
            "suspension": "Notice: {{cafe_name}} portal is temporarily suspended.",
        },
        "whatsapp_templates": {
            "order_ready": "Hi {{customer_name}}, your order #{{order_id}} is ready!",
        },
    }
    rows = PlatformSetting.query.all()
    for row in rows:
        defaults[row.setting_key] = row.setting_value

    rzp_key = (current_app.config.get("RAZORPAY_KEY_ID") or "").strip()
    rzp_secret = (current_app.config.get("RAZORPAY_KEY_SECRET") or "").strip()
    rzp_mock = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
    defaults["_gateway_env_status"] = {
        "razorpay_configured": bool(rzp_key and rzp_secret),
        "razorpay_mock_mode": rzp_mock,
        "key_prefix": f"{rzp_key[:8]}..." if len(rzp_key) > 8 else ("configured" if rzp_key else "unset"),
    }
    return defaults


def update_platform_settings(settings_payload: dict, actor_id: int) -> dict:
    # Security guard: never persist gateway API secrets in DB
    forbidden_keys = {"razorpay_key_id", "razorpay_key_secret", "_gateway_env_status"}
    for key, value in settings_payload.items():
        if key.lower() in forbidden_keys:
            continue
        existing = PlatformSetting.query.filter_by(setting_key=key).first()
        val_obj = value if isinstance(value, dict) else {"value": value}
        if existing:
            existing.setting_value = val_obj
            existing.updated_by = actor_id
        else:
            db.session.add(
                PlatformSetting(
                    setting_key=key,
                    setting_value=val_obj,
                    updated_by=actor_id,
                )
            )
    db.session.commit()
    return get_platform_settings_dict()


def build_platform_analytics() -> dict:
    cafes = Cafe.query.all()
    total_cafes = len(cafes)
    active_cafes = sum(1 for c in cafes if c.status == "active" and c.is_active)
    suspended_cafes = sum(1 for c in cafes if c.status == "suspended")
    pending_cafes = sum(1 for c in cafes if c.status == "pending_approval")
    deleted_cafes = sum(1 for c in cafes if c.status == "deleted")

    # Latest subscription per cafe
    all_subs = Subscription.query.order_by(Subscription.subscription_id.desc()).all()
    latest_sub_by_cafe: dict[int, Subscription] = {}
    for sub in all_subs:
        if sub.cafe_id not in latest_sub_by_cafe:
            latest_sub_by_cafe[sub.cafe_id] = sub

    mrr = Decimal("0.00")
    trial_count = 0
    active_sub_count = 0
    past_due_count = 0
    churned_count = 0
    revenue_by_plan_map: dict[int, dict] = {}

    for plan in Plan.query.order_by(Plan.plan_id.asc()).all():
        revenue_by_plan_map[plan.plan_id] = {
            "plan_id": plan.plan_id,
            "plan_name": plan.name,
            "active_subscriptions": 0,
            "trial_subscriptions": 0,
            "mrr": Decimal("0.00"),
        }

    for sub in latest_sub_by_cafe.values():
        plan = sub.plan
        if sub.status == "trial":
            trial_count += 1
            if plan and plan.plan_id in revenue_by_plan_map:
                revenue_by_plan_map[plan.plan_id]["trial_subscriptions"] += 1
        elif sub.status == "active":
            active_sub_count += 1
            if plan:
                if sub.billing_cycle == "yearly":
                    monthly_equiv = Decimal(str(plan.price_yearly or 0)) / Decimal("12")
                else:
                    monthly_equiv = Decimal(str(plan.price_monthly or 0))
                disc_pct = Decimal(str(sub.discount_percent or 0))
                net_monthly = monthly_equiv * (Decimal("100") - disc_pct) / Decimal("100")
                mrr += net_monthly
                if plan.plan_id in revenue_by_plan_map:
                    revenue_by_plan_map[plan.plan_id]["active_subscriptions"] += 1
                    revenue_by_plan_map[plan.plan_id]["mrr"] += net_monthly
        elif sub.status == "past_due":
            past_due_count += 1
        elif sub.status in ("expired", "cancelled"):
            churned_count += 1

    conversion_denom = active_sub_count + trial_count + churned_count
    trial_conversion_rate = (
        round((active_sub_count / conversion_denom) * 100, 2) if conversion_denom > 0 else 0.0
    )

    # Orders & GMV + Commission Earned
    orders = Order.query.filter(Order.status != "cancelled").all()
    total_orders = Order.query.count()
    gmv = Decimal("0.00")
    commission_earned = Decimal("0.00")
    cafe_stats: dict[int, dict] = {
        c.cafe_id: {
            "cafe_id": c.cafe_id,
            "name": c.name,
            "slug": c.slug,
            "status": c.status,
            "orders": 0,
            "gmv": Decimal("0.00"),
            "commission": Decimal("0.00"),
        }
        for c in cafes
    }

    for order in orders:
        amt = Decimal(str(order.total or 0))
        gmv += amt
        sub = latest_sub_by_cafe.get(order.cafe_id)
        comm_pct = Decimal(str(sub.commission_percent or 0)) if sub else Decimal("0.00")
        comm_amt = amt * comm_pct / Decimal("100")
        commission_earned += comm_amt
        if order.cafe_id in cafe_stats:
            cafe_stats[order.cafe_id]["orders"] += 1
            cafe_stats[order.cafe_id]["gmv"] += amt
            cafe_stats[order.cafe_id]["commission"] += comm_amt

    top_cafes = sorted(cafe_stats.values(), key=lambda x: x["gmv"], reverse=True)[:10]
    paid_invoices_total = (
        db.session.query(func.coalesce(func.sum(Invoice.total_amount), 0))
        .filter(Invoice.status == "paid")
        .scalar()
    )

    return {
        "mrr": float(quantize_money(mrr)),
        "arr": float(quantize_money(mrr * Decimal("12"))),
        "subscription_revenue_collected": float(quantize_money(paid_invoices_total or 0)),
        "cafes": {
            "total": total_cafes,
            "active": active_cafes,
            "suspended": suspended_cafes,
            "pending_approval": pending_cafes,
            "deleted": deleted_cafes,
        },
        "subscriptions": {
            "active": active_sub_count,
            "trial": trial_count,
            "past_due": past_due_count,
            "churned": churned_count,
            "trial_conversion_rate": trial_conversion_rate,
        },
        "gmv": {
            "total_orders": total_orders,
            "non_cancelled_orders": len(orders),
            "total_gmv": float(quantize_money(gmv)),
            "commission_earned": float(quantize_money(commission_earned)),
        },
        "top_cafes": [
            {
                "cafe_id": c["cafe_id"],
                "name": c["name"],
                "slug": c["slug"],
                "status": c["status"],
                "orders": c["orders"],
                "gmv": float(quantize_money(c["gmv"])),
                "commission": float(quantize_money(c["commission"])),
            }
            for c in top_cafes
        ],
        "revenue_by_plan": [
            {
                "plan_id": p["plan_id"],
                "plan_name": p["plan_name"],
                "active_subscriptions": p["active_subscriptions"],
                "trial_subscriptions": p["trial_subscriptions"],
                "mrr": float(quantize_money(p["mrr"])),
            }
            for p in revenue_by_plan_map.values()
        ],
    }


def export_cafe_data_bundle(cafe: Cafe) -> dict:
    categories = Category.query.filter_by(cafe_id=cafe.cafe_id).all()
    items = MenuItem.query.filter_by(cafe_id=cafe.cafe_id).all()
    addon_groups = AddonGroup.query.filter_by(cafe_id=cafe.cafe_id).all()
    discounts = Discount.query.filter_by(cafe_id=cafe.cafe_id).all()
    tables = CafeTable.query.filter_by(cafe_id=cafe.cafe_id).all()
    users = User.query.filter_by(cafe_id=cafe.cafe_id).all()
    orders = Order.query.filter_by(cafe_id=cafe.cafe_id).all()
    subscriptions = Subscription.query.filter_by(cafe_id=cafe.cafe_id).all()
    invoices = Invoice.query.filter_by(cafe_id=cafe.cafe_id).all()

    return {
        "exported_at": utcnow().isoformat(),
        "cafe": cafe.to_dict(),
        "users": [u.to_dict() for u in users],
        "tables": [t.to_dict() for t in tables],
        "categories": [c.to_dict() for c in categories],
        "menu_items": [m.to_dict(include_relations=True, include_schedule=False) for m in items],
        "addon_groups": [g.to_dict(include_addons=True) for g in addon_groups],
        "discounts": [d.to_dict() for d in discounts],
        "orders": [o.to_dict(include_items=True) for o in orders],
        "subscriptions": [s.to_dict(include_plan=True) for s in subscriptions],
        "invoices": [i.to_dict() for i in invoices],
    }


def ensure_bootstrap_super_admin(
    *,
    email: str | None = None,
    password: str | None = None,
    name: str | None = None,
) -> User | None:
    """Idempotently create a default active super_admin user if none exists yet."""
    target_email = (
        email
        or current_app.config.get("SUPERADMIN_EMAIL")
        or "admin@platform.local"
    ).strip().lower()
    target_password = (
        password
        or current_app.config.get("SUPERADMIN_PASSWORD")
        or "Admin@123"
    )
    target_name = (
        name
        or current_app.config.get("SUPERADMIN_NAME")
        or "Platform Super Admin"
    ).strip() or "Platform Super Admin"

    if not target_email or not target_password:
        return None

    try:
        inspector = sa_inspect(db.engine)
        if not inspector.has_table("users"):
            return None
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        if "platform_role" not in user_cols:
            return None

        existing_super_admin = User.query.filter_by(
            role="admin", platform_role="super_admin", is_active=True
        ).first()
        if existing_super_admin is not None:
            return existing_super_admin

        existing_by_email = User.query.filter(func.lower(User.email) == target_email).first()
        if existing_by_email is not None:
            current_app.logger.warning(
                "Super admin bootstrap skipped: account %s already exists with role=%s, platform_role=%s, is_active=%s",
                target_email,
                existing_by_email.role,
                existing_by_email.platform_role,
                existing_by_email.is_active,
            )
            return existing_by_email

        admin_user = User(
            cafe_id=None,
            food_court_id=None,
            name=target_name,
            email=target_email,
            role="admin",
            platform_role="super_admin",
            is_active=True,
        )
        admin_user.set_password(target_password)
        db.session.add(admin_user)
        db.session.commit()
        current_app.logger.info("Bootstrapped super admin account: %s", target_email)
        return admin_user
    except IntegrityError:
        db.session.rollback()
        return User.query.filter(func.lower(User.email) == target_email).first()
    except SQLAlchemyError as exc:
        db.session.rollback()
        current_app.logger.warning("Super admin bootstrap skipped due to DB error: %s", exc)
        return None

