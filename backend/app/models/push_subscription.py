from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func

from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PushSubscription(db.Model):
    __tablename__ = "push_subscriptions"
    __table_args__ = (
        UniqueConstraint("order_id", "endpoint", name="uq_push_sub_order_endpoint"),
    )

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(
        Integer,
        ForeignKey("orders.order_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    endpoint = db.Column(Text, nullable=True)
    p256dh = db.Column(Text, nullable=True)
    auth = db.Column(Text, nullable=True)
    platform = db.Column(String(20), nullable=False, default="web", server_default="web")
    fcm_token = db.Column(Text, nullable=True)
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "order_id": self.order_id,
            "endpoint": self.endpoint,
            "platform": self.platform,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
