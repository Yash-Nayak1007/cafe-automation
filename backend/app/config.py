import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

# Ensure .env is loaded before reading environment variables into config classes
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


DEFAULT_CORS_ORIGINS = [
    "https://cafe-automation-oox9.netlify.app",
    "http://localhost:5173",
]


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(value: str | None) -> list[str]:
    """Parse comma-separated CORS origins, trimming whitespace and trailing slashes."""
    if not value:
        return list(DEFAULT_CORS_ORIGINS)
    origins: list[str] = []
    for raw in value.split(","):
        origin = raw.strip().rstrip("/")
        if origin and origin != "*" and origin not in origins:
            origins.append(origin)
    return origins or list(DEFAULT_CORS_ORIGINS)


class BaseConfig:
    """Base application configuration shared across all environments."""

    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key-change-me-minimum-32-bytes")
    JWT_SECRET_KEY = os.getenv(
        "JWT_SECRET_KEY", "dev-jwt-secret-key-change-me-min-32-bytes"
    )
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg2://cafe_automation:root@localhost:5432/cafe1",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    JWT_ACCESS_TOKEN_EXPIRES = timedelta(
        hours=int(os.getenv("JWT_ACCESS_TOKEN_EXPIRES_HOURS", "24"))
    )
    JWT_TOKEN_LOCATION = ["headers"]
    JWT_HEADER_NAME = "Authorization"
    JWT_HEADER_TYPE = "Bearer"

    CORS_ORIGINS = _parse_origins(os.getenv("CORS_ORIGINS"))
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    SUPERADMIN_EMAIL = (os.getenv("SUPERADMIN_EMAIL") or "admin@platform.local").strip().lower()
    SUPERADMIN_PASSWORD = os.getenv("SUPERADMIN_PASSWORD") or "Admin@123"
    SUPERADMIN_NAME = (os.getenv("SUPERADMIN_NAME") or "Platform Super Admin").strip()

    RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "")
    RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "")
    RAZORPAY_MOCK_MODE = _parse_bool(os.getenv("RAZORPAY_MOCK_MODE"), default=False)
    RAZORPAY_WEBHOOK_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET", "")
    PAYMENT_ENCRYPTION_KEY = os.getenv("PAYMENT_ENCRYPTION_KEY", "")
    VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "")
    VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "")
    VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:support@cafe-automation.local")
    _ENV_AUTO_REFRESH = False


class DevelopmentConfig(BaseConfig):
    """Development environment configuration."""

    DEBUG = True
    _ENV_AUTO_REFRESH = True


class TestingConfig(BaseConfig):
    """Testing environment configuration."""

    TESTING = True
    SQLALCHEMY_DATABASE_URI = os.getenv("TEST_DATABASE_URL", "sqlite:///:memory:")
    SQLALCHEMY_ENGINE_OPTIONS = {}
    CORS_ORIGINS = list(DEFAULT_CORS_ORIGINS)
    FRONTEND_URL = "http://localhost:5173"
    RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "rzp_test_demo_key_id")
    RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "rzp_test_demo_key_secret")
    RAZORPAY_MOCK_MODE = True
    PAYMENT_ENCRYPTION_KEY = os.getenv(
        "PAYMENT_ENCRYPTION_KEY", "dGVzdC1wYXltZW50LWVuY3J5cHRpb24ta2V5LTAwMzI="
    )


class ProductionConfig(BaseConfig):
    """Production environment configuration."""

    DEBUG = False


CONFIG_MAP = {
    "development": DevelopmentConfig,
    "testing": TestingConfig,
    "production": ProductionConfig,
}
