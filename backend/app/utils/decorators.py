from datetime import datetime, timezone
from functools import wraps

from flask import g
from flask_jwt_extended import get_jwt, get_jwt_identity, verify_jwt_in_request

from app.models.platform import UserSession
from app.models.user import User
from app.utils.error_handlers import ForbiddenError, UnauthorizedError


def _load_and_validate_jwt_user():
    """Verify JWT, token_version, active UserSession, and active User row."""
    verify_jwt_in_request()

    identity = get_jwt_identity()
    claims = get_jwt()

    try:
        user_id = int(identity)
    except (TypeError, ValueError) as exc:
        raise UnauthorizedError("Invalid token subject") from exc

    user = User.query.filter_by(user_id=user_id).first()
    if user is None or not user.is_active:
        raise UnauthorizedError("User account is inactive or does not exist")

    claim_role = claims.get("role")
    if claim_role is None or claim_role != user.role:
        raise UnauthorizedError("Token role claim mismatch")

    if user.role == "admin":
        claim_platform_role = claims.get("platform_role")
        if claim_platform_role is not None and claim_platform_role != user.platform_role:
            raise UnauthorizedError("Token platform_role claim mismatch")

    token_version = claims.get("tv")
    if token_version is not None and token_version != user.token_version:
        raise UnauthorizedError("Session has been invalidated. Please sign in again.")

    jti = claims.get("jti")
    if jti:
        session = UserSession.query.filter_by(jti=jti).first()
        if session is not None and session.is_revoked:
            raise UnauthorizedError("Authentication session has been revoked")

    return user, claims


def _validate_user_tenant_context(user: User, claims: dict) -> None:
    """Validate cafe or food court status depending on user role."""
    if user.role in ("owner", "manager", "staff"):
        cafe_id = claims.get("cafe_id")
        if cafe_id is None or user.cafe_id != cafe_id:
            raise UnauthorizedError("Token missing cafe_id claim")
        if user.cafe is None or not user.cafe.is_active or user.cafe.status == "deleted":
            raise ForbiddenError("Cafe account is inactive")
        if user.cafe.status == "suspended":
            raise ForbiddenError("Cafe account is suspended. Please contact platform support.")
        if user.cafe.status in ("pending_approval", "rejected"):
            raise ForbiddenError("Cafe registration is not approved")
    elif user.role == "food_court_manager":
        if user.food_court_id is None or user.food_court is None or not user.food_court.is_active:
            raise ForbiddenError("Food court account is inactive or unassigned")
    elif user.role == "admin":
        if not user.platform_role:
            raise ForbiddenError("Admin account is missing platform_role")


def _bind_request_context(user: User, claims: dict) -> None:
    g.current_user = user
    g.current_cafe = user.cafe
    g.current_cafe_id = user.cafe_id
    g.current_food_court = user.food_court
    g.current_food_court_id = user.food_court_id
    g.current_role = user.role
    g.current_platform_role = user.platform_role
    g.current_jwt_claims = claims


def role_required(*allowed_roles: str):
    """Verify JWT, load active user/tenant context into flask.g, and enforce allowed roles."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user, claims = _load_and_validate_jwt_user()
            _validate_user_tenant_context(user, claims)

            if allowed_roles and user.role not in allowed_roles:
                raise ForbiddenError(
                    f"Role '{user.role}' is not authorized for this endpoint"
                )

            _bind_request_context(user, claims)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def platform_role_required(*allowed_platform_roles: str):
    """Verify JWT for role 'admin' and enforce allowed platform_role values."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user, claims = _load_and_validate_jwt_user()
            _validate_user_tenant_context(user, claims)

            if user.role != "admin" or claims.get("role") != "admin":
                raise ForbiddenError("Platform admin access required")

            claim_platform_role = claims.get("platform_role")
            if (
                allowed_platform_roles
                and (
                    user.platform_role not in allowed_platform_roles
                    or (claim_platform_role is not None and claim_platform_role not in allowed_platform_roles)
                )
            ):
                raise ForbiddenError(
                    f"Platform role '{user.platform_role}' is not authorized for this endpoint"
                )

            _bind_request_context(user, claims)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def utcnow() -> datetime:
    return datetime.now(timezone.utc)
