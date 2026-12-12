from sqlalchemy import Boolean, ForeignKey, Integer, String, UniqueConstraint
from app.extensions import db


class Category(db.Model):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("cafe_id", "name", name="uq_categories_cafe_name"),
    )

    category_id = db.Column(db.Integer, primary_key=True)
    cafe_id = db.Column(
        db.Integer, ForeignKey("cafes.cafe_id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = db.Column(String(120), nullable=False)
    display_order = db.Column(Integer, nullable=False, default=0, server_default="0")
    is_active = db.Column(Boolean, nullable=False, default=True, server_default=db.true())

    cafe = db.relationship("Cafe", back_populates="categories")
    menu_items = db.relationship("MenuItem", back_populates="category")

    def to_dict(self) -> dict:
        return {
            "category_id": self.category_id,
            "cafe_id": self.cafe_id,
            "name": self.name,
            "display_order": self.display_order,
            "is_active": self.is_active,
        }
