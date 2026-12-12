from functools import wraps

from flask import g
from flask_jwt_extended import get_jwt, get_jwt_identity, verify_jwt_in_request

from app.models.user import User
from app.utils.error_handlers import ForbiddenError, UnauthorizedError


def role_required(*allowed_roles: str):
    """Verify JWT, load active user/cafe into flask.g, and enforce allowed roles."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()

            identity = get_jwt_identity()
            claims = get_jwt()

            try:
                user_id = int(identity)
            except (TypeError, ValueError) as exc:
                raise UnauthorizedError("Invalid token subject") from exc

            cafe_id = claims.get("cafe_id")
            if cafe_id is None:
                raise UnauthorizedError("Token missing cafe_id claim")

            user = User.query.filter_by(user_id=user_id, cafe_id=cafe_id).first()
            if user is None or not user.is_active:
                raise UnauthorizedError("User account is inactive or does not exist")

            if user.cafe is None or not user.cafe.is_active:
                raise ForbiddenError("Cafe account is inactive")

            if allowed_roles and user.role not in allowed_roles:
                raise ForbiddenError(
                    f"Role '{user.role}' is not authorized for this endpoint"
                )

            g.current_user = user
            g.current_cafe = user.cafe
            g.current_cafe_id = user.cafe_id
            g.current_role = user.role
            return fn(*args, **kwargs)

        return wrapper

    return decorator
