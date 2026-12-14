from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint, func

from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CafeTable(db.Model):
    __tablename__ = "cafe_tables"
    __table_args__ = (
        UniqueConstraint("cafe_id", "table_no", name="uq_cafe_tables_cafe_table_no"),
    )

    table_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    table_no = db.Column(String(50), nullable=False)
    label = db.Column(String(100), nullable=True)
    capacity = db.Column(Integer, nullable=True)
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(
        DateTime(timezone=True), nullable=False, default=utcnow, server_default=func.now()
    )

    cafe = db.relationship("Cafe", back_populates="tables")

    def to_dict(self, frontend_url: str | None = None) -> dict:
        data = {
            "table_id": self.table_id,
            "cafe_id": self.cafe_id,
            "table_no": self.table_no,
            "label": self.label,
            "capacity": self.capacity,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        if frontend_url:
            base = frontend_url.rstrip("/")
            data["qr_url"] = f"{base}/c/{self.cafe_id}/menu?table={self.table_no}"
        return data

