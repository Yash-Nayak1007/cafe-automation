from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func

from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def mask_key_id(key_id: str | None) -> str | None:
    if not key_id:
        return None
    cleaned = key_id.strip()
    if len(cleaned) <= 8:
        return "*" * max(0, len(cleaned) - 4) + cleaned[-4:]
    if cleaned.startswith("rzp_test_") or cleaned.startswith("rzp_live_"):
        prefix = cleaned[:9]
        suffix = cleaned[-4:] if len(cleaned) > 13 else ""
        masked_len = max(4, len(cleaned) - len(prefix) - len(suffix))
        return f"{prefix}{'*' * masked_len}{suffix}"
    return f"{cleaned[:4]}{'*' * max(4, len(cleaned) - 8)}{cleaned[-4:]}"


class CafePaymentGateway(db.Model):
    __tablename__ = "cafe_payment_gateways"

    gateway_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer,
        ForeignKey("cafes.cafe_id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    key_id = db.Column(String(100), nullable=False)
    key_secret_encrypted = db.Column(Text, nullable=False)
    webhook_secret_encrypted = db.Column(Text, nullable=True)
    is_enabled = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    verified_at = db.Column(DateTime(timezone=True), nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )
    updated_at = db.Column(
        DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
    )

    cafe = db.relationship("Cafe", back_populates="payment_gateway")

    def environment(self) -> str:
        kid = (self.key_id or "").strip()
        if kid.startswith("rzp_test_"):
            return "test"
        if kid.startswith("rzp_live_"):
            return "live"
        return "unconfigured"

    def is_verified(self) -> bool:
        return self.verified_at is not None

    def is_ready(self) -> bool:
        return bool(
            self.is_enabled
            and self.verified_at is not None
            and (self.key_id or "").strip()
            and self.key_secret_encrypted
        )

    def to_dict(self, webhook_url: str | None = None) -> dict:
        data = {
            "gateway_id": self.gateway_id,
            "cafe_id": self.cafe_id,
            "provider": "razorpay",
            "key_id_masked": mask_key_id(self.key_id),
            "is_enabled": bool(self.is_enabled),
            "is_verified": self.is_verified(),
            "configured": self.is_ready(),
            "environment": self.environment(),
            "webhook_configured": bool(self.webhook_secret_encrypted),
            "verified_at": self.verified_at.isoformat() if self.verified_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if webhook_url is not None:
            data["webhook_url"] = webhook_url
        return data
