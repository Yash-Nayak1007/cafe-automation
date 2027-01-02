import os
from pathlib import Path

from dotenv import dotenv_values, load_dotenv
from flask import Flask

from app.config import CONFIG_MAP, _parse_bool, _parse_origins
from app.extensions import cors, db, jwt, migrate
from app.utils.error_handlers import register_error_handlers


def create_app(config_name: str | None = None) -> Flask:
    """Application factory for the Cafe Automation System backend."""
    backend_dir = Path(__file__).resolve().parent.parent
    env_path = backend_dir / ".env"
    load_dotenv(env_path)

    selected_config = (
        config_name or os.getenv("FLASK_ENV") or "development"
    ).strip().lower()
    config_cls = CONFIG_MAP.get(selected_config, CONFIG_MAP["development"])

    app = Flask(__name__)
    app.config.from_object(config_cls)
    if selected_config == "testing":
        test_db_url = os.getenv("TEST_DATABASE_URL")
        if test_db_url:
            app.config["SQLALCHEMY_DATABASE_URI"] = test_db_url
    app.config["_ENV_FILE_PATH"] = str(env_path)

    # In development, refresh from .env so Werkzeug reloader picks up .env edits
    if selected_config == "development" and env_path.is_file():
        env_vals = dotenv_values(env_path)
        if "RAZORPAY_KEY_ID" in env_vals and env_vals["RAZORPAY_KEY_ID"] is not None:
            app.config["RAZORPAY_KEY_ID"] = env_vals["RAZORPAY_KEY_ID"]
        if "RAZORPAY_KEY_SECRET" in env_vals and env_vals["RAZORPAY_KEY_SECRET"] is not None:
            app.config["RAZORPAY_KEY_SECRET"] = env_vals["RAZORPAY_KEY_SECRET"]
        if "RAZORPAY_MOCK_MODE" in env_vals:
            app.config["RAZORPAY_MOCK_MODE"] = _parse_bool(
                env_vals["RAZORPAY_MOCK_MODE"], default=False
            )
        if "RAZORPAY_WEBHOOK_SECRET" in env_vals and env_vals["RAZORPAY_WEBHOOK_SECRET"] is not None:
            app.config["RAZORPAY_WEBHOOK_SECRET"] = env_vals["RAZORPAY_WEBHOOK_SECRET"]
        if "PAYMENT_ENCRYPTION_KEY" in env_vals and env_vals["PAYMENT_ENCRYPTION_KEY"] is not None:
            app.config["PAYMENT_ENCRYPTION_KEY"] = env_vals["PAYMENT_ENCRYPTION_KEY"]
        if "FRONTEND_URL" in env_vals and env_vals["FRONTEND_URL"]:
            app.config["FRONTEND_URL"] = env_vals["FRONTEND_URL"].rstrip("/")
        if "VAPID_PUBLIC_KEY" in env_vals and env_vals["VAPID_PUBLIC_KEY"] is not None:
            app.config["VAPID_PUBLIC_KEY"] = env_vals["VAPID_PUBLIC_KEY"]
        if "VAPID_PRIVATE_KEY" in env_vals and env_vals["VAPID_PRIVATE_KEY"] is not None:
            app.config["VAPID_PRIVATE_KEY"] = env_vals["VAPID_PRIVATE_KEY"]
        if "VAPID_SUBJECT" in env_vals and env_vals["VAPID_SUBJECT"] is not None:
            app.config["VAPID_SUBJECT"] = env_vals["VAPID_SUBJECT"]
    app.json.sort_keys = False

    allowed_origins = (
        list(app.config["CORS_ORIGINS"])
        if selected_config == "testing"
        else _parse_origins(os.getenv("CORS_ORIGINS"))
    )
    app.config["CORS_ORIGINS"] = allowed_origins
    # Temporary startup log to verify resolved CORS origins in Render logs
    print(f"[CORS] Allowed origins: {allowed_origins}", flush=True)
    app.logger.info("CORS allowed origins: %s", allowed_origins)

    # Initialize extensions
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={
            r"/*": {
                "origins": allowed_origins,
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization"],
                "max_age": 600,
            }
        },
        supports_credentials=True,
    )

    # Import models so SQLAlchemy / Alembic metadata sees every table
    from app import models  # noqa: F401
    from app.main import health_bp
    from app.routes import (
        admin_bp,
        auth_bp,
        customer_bp,
        food_court_bp,
        manager_bp,
        owner_bp,
        stall_bp,
        super_admin_bp,
        webhooks_bp,
    )

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(owner_bp)
    app.register_blueprint(manager_bp)
    app.register_blueprint(customer_bp)
    app.register_blueprint(food_court_bp)
    app.register_blueprint(stall_bp)
    app.register_blueprint(super_admin_bp)
    app.register_blueprint(webhooks_bp)

    register_error_handlers(app)

    import json as _json
    import click

    @app.cli.command("billing-renewals")
    @click.option("--dry-run", is_flag=True, help="Evaluate without writing invoices or status changes.")
    def billing_renewals_command(dry_run: bool):
        """Generate renewal invoices 7 days before expiry and advance grace periods."""
        from app.services.subscription_service import run_daily_subscription_billing

        summary = run_daily_subscription_billing(dry_run=dry_run)
        click.echo(_json.dumps(summary))

    if selected_config != "testing":
        if os.getenv("SUPERADMIN_EMAIL"):
            app.config["SUPERADMIN_EMAIL"] = os.getenv("SUPERADMIN_EMAIL").strip().lower()
        if os.getenv("SUPERADMIN_PASSWORD"):
            app.config["SUPERADMIN_PASSWORD"] = os.getenv("SUPERADMIN_PASSWORD")
        if os.getenv("SUPERADMIN_NAME"):
            app.config["SUPERADMIN_NAME"] = os.getenv("SUPERADMIN_NAME").strip()

        from app.services.super_admin_service import ensure_bootstrap_super_admin

        with app.app_context():
            ensure_bootstrap_super_admin()

    return app
