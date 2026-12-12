from flask import Blueprint, g
from flask_jwt_extended import create_access_token

from app.extensions import db
from app.models.cafe import Cafe
from app.models.user import User
from app.schemas.auth_schema import ChangePasswordSchema, LoginSchema, RegisterSchema
from app.utils.decorators import role_required
from app.utils.error_handlers import ConflictError, ForbiddenError, UnauthorizedError
from app.utils.helpers import generate_unique_slug, get_json_body, slugify

auth_bp = Blueprint("auth", __name__, url_prefix="/auth")

register_schema = RegisterSchema()
login_schema = LoginSchema()
change_password_schema = ChangePasswordSchema()


def _issue_user_token(user: User) -> str:
    return create_access_token(
        identity=str(user.user_id),
        additional_claims={"role": user.role, "cafe_id": user.cafe_id},
    )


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

    access_token = _issue_user_token(owner)
    return {
        "access_token": access_token,
        "token_type": "Bearer",
        "user": owner.to_dict(),
        "cafe": cafe.to_dict(),
    }, 201


def login_handler():
    """Authenticate an active user of an active cafe and issue a JWT."""
    payload = login_schema.load(get_json_body())

    user = User.query.filter_by(email=payload["email"]).first()
    if user is None or not user.check_password(payload["password"]):
        raise UnauthorizedError("Invalid email or password")

    if not user.is_active:
        raise ForbiddenError("User account is inactive")

    if user.cafe is None or not user.cafe.is_active:
        raise ForbiddenError("Cafe account is inactive")

    access_token = _issue_user_token(user)
    return {
        "access_token": access_token,
        "token_type": "Bearer",
        "user": user.to_dict(),
        "cafe": user.cafe.to_dict(),
    }, 200


@role_required("owner", "manager", "staff")
def me_handler():
    """Return the authenticated user and cafe profile."""
    return {
        "user": g.current_user.to_dict(),
        "cafe": g.current_cafe.to_dict(),
    }, 200


@role_required("owner", "manager", "staff")
def change_password_handler():
    """Change the currently authenticated user's password."""
    payload = change_password_schema.load(get_json_body())

    if not g.current_user.check_password(payload["current_password"]):
        raise UnauthorizedError("Current password is incorrect")

    g.current_user.set_password(payload["new_password"])
    db.session.commit()
    return {"message": "Password changed successfully"}, 200


@role_required("owner", "manager", "staff")
def refresh_handler():
    """Issue a fresh JWT access token for the currently authenticated user."""
    access_token = _issue_user_token(g.current_user)
    return {
        "access_token": access_token,
        "token_type": "Bearer",
        "user": g.current_user.to_dict(),
    }, 200


auth_bp.add_url_rule("/register", view_func=register_cafe_owner_handler, methods=["POST"])
auth_bp.add_url_rule("/login", view_func=login_handler, methods=["POST"])
auth_bp.add_url_rule("/me", view_func=me_handler, methods=["GET"])
auth_bp.add_url_rule("/change-password", view_func=change_password_handler, methods=["POST"])
auth_bp.add_url_rule("/refresh", view_func=refresh_handler, methods=["POST"])
