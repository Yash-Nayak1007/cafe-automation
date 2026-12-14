from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, func
from werkzeug.security import check_password_hash, generate_password_hash

from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('owner', 'manager', 'staff', 'food_court_manager', 'admin')",
            name="ck_users_role",
        ),
        CheckConstraint(
            "platform_role IS NULL OR platform_role IN ('super_admin', 'billing_admin', 'support_admin')",
            name="ck_users_platform_role",
        ),
    )

    user_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=True, index=True
    )
    food_court_id = db.Column(
        db.Integer,
        ForeignKey("food_courts.food_court_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name = db.Column(String(150), nullable=False)
    email = db.Column(String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(String(255), nullable=False)
    role = db.Column(String(30), nullable=False)
    platform_role = db.Column(String(30), nullable=True)
    token_version = db.Column(Integer, nullable=False, default=1, server_default="1")
    last_login_at = db.Column(DateTime(timezone=True), nullable=True)
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    cafe = db.relationship("Cafe", back_populates="users")
    food_court = db.relationship("FoodCourt", back_populates="managers")

    def set_password(self, password: str) -> None:
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def to_dict(self) -> dict:
        return {
            "user_id": self.user_id,
            "cafe_id": self.cafe_id,
            "food_court_id": self.food_court_id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "platform_role": self.platform_role,
            "is_active": self.is_active,
            "last_login_at": self.last_login_at.isoformat() if self.last_login_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
