import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask

from app.config import CONFIG_MAP
from app.extensions import cors, db, jwt, migrate
from app.utils.error_handlers import register_error_handlers


def create_app(config_name: str | None = None) -> Flask:
    """Application factory for the Cafe Automation System backend."""
    backend_dir = Path(__file__).resolve().parent.parent
    load_dotenv(backend_dir / ".env")

    selected_config = (
        config_name or os.getenv("FLASK_ENV") or "development"
    ).strip().lower()
    config_cls = CONFIG_MAP.get(selected_config, CONFIG_MAP["development"])

    app = Flask(__name__)
    app.config.from_object(config_cls)
    app.json.sort_keys = False

    # Initialize extensions
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={r"/*": {"origins": app.config.get("CORS_ORIGINS", ["http://localhost:5173"])}},
        supports_credentials=True,
    )

    # Import models so SQLAlchemy / Alembic metadata sees every table
    from app import models  # noqa: F401
    from app.main import health_bp
    from app.routes import admin_bp, auth_bp, customer_bp, manager_bp, owner_bp

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(owner_bp)
    app.register_blueprint(manager_bp)
    app.register_blueprint(customer_bp)

    register_error_handlers(app)
    return app
