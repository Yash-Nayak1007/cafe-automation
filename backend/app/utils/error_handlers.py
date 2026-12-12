from marshmallow import ValidationError as MarshmallowValidationError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.exceptions import HTTPException

from app.extensions import db, jwt


class APIError(Exception):
    """Base application exception rendered as JSON {"error": message}."""

    def __init__(self, message: str, status_code: int = 400, details=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.details = details

    def to_response(self):
        payload = {"error": self.message}
        if self.details is not None:
            payload["details"] = self.details
        return payload, self.status_code


class BadRequestError(APIError):
    def __init__(self, message: str = "Bad request", details=None):
        super().__init__(message, status_code=400, details=details)


class UnauthorizedError(APIError):
    def __init__(self, message: str = "Authentication required", details=None):
        super().__init__(message, status_code=401, details=details)


class ForbiddenError(APIError):
    def __init__(self, message: str = "Forbidden", details=None):
        super().__init__(message, status_code=403, details=details)


class NotFoundError(APIError):
    def __init__(self, message: str = "Resource not found", details=None):
        super().__init__(message, status_code=404, details=details)


class ConflictError(APIError):
    def __init__(self, message: str = "Resource conflict", details=None):
        super().__init__(message, status_code=409, details=details)


class UnprocessableError(APIError):
    def __init__(self, message: str = "Validation failed", details=None):
        super().__init__(message, status_code=422, details=details)


def register_error_handlers(app) -> None:
    """Register global Flask and JWT JSON error handlers."""

    @app.errorhandler(APIError)
    def handle_api_error(err: APIError):
        return err.to_response()

    @app.errorhandler(MarshmallowValidationError)
    def handle_marshmallow_validation_error(err: MarshmallowValidationError):
        return {"error": "Validation failed", "details": err.messages}, 422

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        message = err.description or err.name or "HTTP error"
        return {"error": message}, err.code or 500

    @app.errorhandler(IntegrityError)
    def handle_integrity_error(err: IntegrityError):
        db.session.rollback()
        return {"error": "Conflict: duplicate or invalid reference"}, 409

    @app.errorhandler(SQLAlchemyError)
    def handle_sqlalchemy_error(err: SQLAlchemyError):
        db.session.rollback()
        return {"error": "Database operation failed"}, 500

    @app.errorhandler(Exception)
    def handle_unexpected_error(err: Exception):
        db.session.rollback()
        app.logger.exception("Unhandled exception: %s", err)
        return {"error": "Internal server error"}, 500

    @jwt.unauthorized_loader
    def handle_missing_jwt(reason: str):
        return {"error": f"Missing or invalid authorization header: {reason}"}, 401

    @jwt.invalid_token_loader
    def handle_invalid_jwt(reason: str):
        return {"error": f"Invalid authentication token: {reason}"}, 401

    @jwt.expired_token_loader
    def handle_expired_jwt(jwt_header, jwt_payload):
        return {"error": "Authentication token has expired"}, 401

    @jwt.revoked_token_loader
    def handle_revoked_jwt(jwt_header, jwt_payload):
        return {"error": "Authentication token has been revoked"}, 401

    @jwt.needs_fresh_token_loader
    def handle_fresh_jwt_required(jwt_header, jwt_payload):
        return {"error": "Fresh authentication token required"}, 401

    @jwt.user_lookup_error_loader
    def handle_user_lookup_error(jwt_header, jwt_payload):
        return {"error": "User not found"}, 401
