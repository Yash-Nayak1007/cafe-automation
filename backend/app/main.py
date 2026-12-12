import os

from flask import Blueprint, jsonify
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health_check():
    """Public database connectivity health check."""
    try:
        db.session.execute(text("SELECT 1"))
        return jsonify({"status": "ok", "database": "connected"}), 200
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify(
            {
                "error": "Database connection failed",
                "status": "error",
                "database": "disconnected",
            }
        ), 503


def __getattr__(name: str):
    if name == "app":
        from app import create_app

        app_instance = create_app()
        globals()["app"] = app_instance
        return app_instance
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


if __name__ == "__main__":
    from app import create_app

    flask_app = create_app()
    port = int(os.getenv("PORT", "5000"))
    flask_app.run(host="0.0.0.0", port=port, debug=flask_app.config.get("DEBUG", False))
