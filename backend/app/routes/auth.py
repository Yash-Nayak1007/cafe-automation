from datetime import datetime, timedelta, timezone

from flask import Blueprint, current_app, g, request
from flask_jwt_extended import create_access_token, decode_token
from sqlalchemy import func

from app.extensions import db
from app.models.cafe import Cafe
from app.models.platform import Announcement, LoginHistory, PlatformSetting, UserSession
from app.models.user import User
from app.schemas.auth_schema import ChangePasswordSchema, LoginSchema, RegisterSchema
from app.utils.decorators import role_required
from app.utils.error_handlers import ConflictError, ForbiddenError, UnauthorizedError
from app.utils.helpers import generate_unique_slug, get_json_body, slugify

auth_bp = Blueprint("auth", __name__, url_prefix="/auth")

register_schema = RegisterSchema()
login_schema = LoginSchema()
change_password_schema = ChangePasswordSchema()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _client_ip() -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (request.remote_addr or "")[:64] or None


def _user_agent() -> str | None:
    ua = request.headers.get("User-Agent")
    return ua[:255] if ua else None


def _record_login_history(
    *,
    email: str,
    success: bool,
    user: User | None = None,
    failure_reason: str | None = None,
) -> None:
    try:
        db.session.add(
            LoginHistory(
                user_id=user.user_id if user else None,
                email=email,
                role=user.role if user else None,
                cafe_id=user.cafe_id if user else None,
                success=success,
                ip_address=_client_ip(),
                user_agent=_user_agent(),
                failure_reason=failure_reason,
            )
        )
        db.session.commit()
    except Exception:
        db.session.rollback()


def issue_user_token(
    user: User,
    extra_claims: dict | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a JWT access token and persist a revocable UserSession."""
    claims = {
        "role": user.role,
        "cafe_id": user.cafe_id,
        "food_court_id": user.food_court_id,
        "platform_role": user.platform_role,
        "tv": user.token_version,
    }
    if extra_claims:
        claims.update(extra_claims)

    token = create_access_token(
        identity=str(user.user_id),
        additional_claims=claims,
        expires_delta=expires_delta,
    )
    decoded = decode_token(token)
    jti = decoded.get("jti")
    exp_ts = decoded.get("exp")
    expires_at = datetime.fromtimestamp(exp_ts, tz=timezone.utc) if exp_ts else None

    if jti:
        db.session.add(
            UserSession(
                jti=jti,
                user_id=user.user_id,
                ip_address=_client_ip(),
                user_agent=_user_agent(),
                is_revoked=False,
                expires_at=expires_at,
                last_seen_at=_utcnow(),
            )
        )
        db.session.commit()

    return token


def _require_cafe_approval_setting() -> bool:
    setting = PlatformSetting.query.filter_by(setting_key="require_cafe_approval").first()
    if setting and isinstance(setting.setting_value, dict):
        return bool(setting.setting_value.get("enabled", False))
    return False


def register_cafe_owner_handler():
    """Public registration creating a new cafe and its initial owner account."""
    payload = register_schema.load(get_json_body())

    existing_user = User.query.filter_by(email=payload["email"]).first()
    if existing_user is not None:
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
            lambda candidate: Cafe.query.filter_by(slug=candidate).first() is not None,
        )

    needs_approval = _require_cafe_approval_setting()
    cafe = Cafe(
        name=payload["cafe_name"],
        slug=cafe_slug,
        owner_name=payload["owner_name"],
        phone=payload.get("phone"),
        email=payload.get("cafe_email") or payload["email"],
        address=payload.get("address"),
        currency=payload.get("currency", "INR"),
        tax_percent=payload.get("tax_percent", 5),
        is_active=True,
        is_open=True,
        status="pending_approval" if needs_approval else "active",
        approved_at=None if needs_approval else _utcnow(),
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
    db.session.commit()

    if needs_approval:
        return {
            "pending_approval": True,
            "message": "Cafe registered and awaiting platform admin approval.",
            "user": owner.to_dict(),
            "cafe": cafe.to_dict(),
        }, 201

    access_token = issue_user_token(owner)
    return {
        "access_token": access_token,
        "token_type": "Bearer",
        "user": owner.to_dict(),
        "cafe": cafe.to_dict(),
    }, 201


def _authenticate_for_portal(
    *,
    allowed_roles: tuple[str, ...] | None = None,
    portal_name: str = "portal",
    require_stall: bool = False,
):
    """Authenticate an active user, enforce optional portal role rules, and issue a JWT."""
    payload = login_schema.load(get_json_body())
    email = payload["email"]

    user = User.query.filter(func.lower(User.email) == email).first()
    if user is None or not user.check_password(payload["password"]):
        _record_login_history(
            email=email, success=False, user=user, failure_reason="Invalid credentials"
        )
        raise UnauthorizedError("Invalid email or password")

    if not user.is_active:
        _record_login_history(
            email=email, success=False, user=user, failure_reason="User inactive"
        )
        raise ForbiddenError("User account is inactive")

    if allowed_roles is not None and user.role not in allowed_roles:
        _record_login_history(
            email=email,
            success=False,
            user=user,
            failure_reason=f"Wrong portal ({portal_name}) for role '{user.role}'",
        )
        raise ForbiddenError(
            f"Accounts with role '{user.role}' cannot sign in through {portal_name}"
        )

    if require_stall:
        is_stall_cafe = bool(
            user.cafe
            and (
                getattr(user.cafe, "outlet_type", "cafe") == "stall"
                or user.cafe.food_court_id is not None
            )
        )
        if not is_stall_cafe:
            _record_login_history(
                email=email,
                success=False,
                user=user,
                failure_reason="Non-stall account attempted stall login",
            )
            raise ForbiddenError("Only food court stall accounts can sign in to the Stall Console")

    if user.role in ("owner", "manager", "staff"):
        if user.cafe is None or not user.cafe.is_active or user.cafe.status == "deleted":
            _record_login_history(
                email=email, success=False, user=user, failure_reason="Cafe inactive"
            )
            raise ForbiddenError("Cafe account is inactive")
        if user.cafe.status == "suspended":
            _record_login_history(
                email=email, success=False, user=user, failure_reason="Cafe suspended"
            )
            raise ForbiddenError(
                "Cafe account is suspended. Please contact platform support."
            )
        if user.cafe.status in ("pending_approval", "rejected"):
            _record_login_history(
                email=email,
                success=False,
                user=user,
                failure_reason=f"Cafe status: {user.cafe.status}",
            )
            raise ForbiddenError("Cafe registration is awaiting approval or was rejected")
    elif user.role == "food_court_manager":
        if user.food_court is None or not user.food_court.is_active:
            _record_login_history(
                email=email,
                success=False,
                user=user,
                failure_reason="Food court inactive or unassigned",
            )
            raise ForbiddenError("Food court account is inactive or unassigned")
    elif user.role == "admin":
        if not user.platform_role:
            _record_login_history(
                email=email,
                success=False,
                user=user,
                failure_reason="Missing platform_role",
            )
            raise ForbiddenError("Admin account is missing platform_role")

    user.last_login_at = _utcnow()
    db.session.commit()

    access_token = issue_user_token(user)
    _record_login_history(email=email, success=True, user=user)

    return {
        "access_token": access_token,
        "token_type": "Bearer",
        "user": user.to_dict(),
        "cafe": user.cafe.to_dict() if user.cafe else None,
        "food_court": user.food_court.to_dict() if user.food_court else None,
    }, 200


def login_handler():
    """General login endpoint supporting all active account types."""
    return _authenticate_for_portal(allowed_roles=None, portal_name="Auth Portal")


def owner_login_handler():
    """Owner portal login — rejects platform admins, food court managers, and non-owners."""
    return _authenticate_for_portal(
        allowed_roles=("owner",), portal_name="Cafe Owner Portal"
    )


def manager_login_handler():
    """Manager/Kitchen portal login — rejects platform admins and food court managers."""
    return _authenticate_for_portal(
        allowed_roles=("owner", "manager", "staff"), portal_name="Manager & Kitchen Portal"
    )


def admin_cafe_login_handler():
    """Cafe-admin prefix login — rejects platform admins and food court managers."""
    return _authenticate_for_portal(
        allowed_roles=("owner", "manager", "staff"), portal_name="Cafe Admin Portal"
    )


def superadmin_login_handler():
    """Super Admin Console login — rejects all non-admin accounts."""
    return _authenticate_for_portal(
        allowed_roles=("admin",), portal_name="Super Admin Console"
    )


def food_court_login_handler():
    """Food Court Manager portal login — rejects cafe staff/owners."""
    return _authenticate_for_portal(
        allowed_roles=("food_court_manager", "admin"),
        portal_name="Food Court Manager Portal",
    )


def stall_login_handler():
    """Stall Console login — requires stall owner/manager/staff and rejects admins."""
    return _authenticate_for_portal(
        allowed_roles=("owner", "manager", "staff"),
        portal_name="Stall Console",
        require_stall=True,
    )


@role_required("owner", "manager", "staff", "food_court_manager", "admin")
def me_handler():
    """Return the authenticated user and tenant profile."""
    impersonated_by = (g.current_jwt_claims or {}).get("impersonated_by")
    return {
        "user": g.current_user.to_dict(),
        "cafe": g.current_cafe.to_dict() if g.current_cafe else None,
        "food_court": g.current_food_court.to_dict() if g.current_food_court else None,
        "impersonated": bool(impersonated_by),
        "impersonated_by": impersonated_by,
    }, 200


@role_required("owner", "manager", "staff", "food_court_manager", "admin")
def change_password_handler():
    """Change the currently authenticated user's password."""
    payload = change_password_schema.load(get_json_body())

    if not g.current_user.check_password(payload["current_password"]):
        raise UnauthorizedError("Current password is incorrect")

    g.current_user.set_password(payload["new_password"])
    db.session.commit()
    return {"message": "Password changed successfully"}, 200


@role_required("owner", "manager", "staff", "food_court_manager", "admin")
def refresh_handler():
    """Issue a fresh JWT access token for the currently authenticated user."""
    access_token = issue_user_token(g.current_user)
    return {
        "access_token": access_token,
        "token_type": "Bearer",
        "user": g.current_user.to_dict(),
    }, 200


@role_required("owner", "manager", "staff", "food_court_manager", "admin")
def list_active_announcements_handler():
    now = _utcnow()
    rows = Announcement.query.filter_by(is_active=True).order_by(Announcement.created_at.desc()).all()
    active_list = []
    for ann in rows:
        if ann.starts_at:
            s = ann.starts_at if ann.starts_at.tzinfo else ann.starts_at.replace(tzinfo=timezone.utc)
            if now < s:
                continue
        if ann.ends_at:
            e = ann.ends_at if ann.ends_at.tzinfo else ann.ends_at.replace(tzinfo=timezone.utc)
            if now > e:
                continue
        active_list.append(ann.to_dict())
    return {"announcements": active_list}, 200


auth_bp.add_url_rule("/register", view_func=register_cafe_owner_handler, methods=["POST"])
auth_bp.add_url_rule("/login", view_func=login_handler, methods=["POST"])
auth_bp.add_url_rule("/me", view_func=me_handler, methods=["GET"])
auth_bp.add_url_rule("/change-password", view_func=change_password_handler, methods=["POST"])
auth_bp.add_url_rule("/refresh", view_func=refresh_handler, methods=["POST"])
auth_bp.add_url_rule("/announcements", view_func=list_active_announcements_handler, methods=["GET"])
