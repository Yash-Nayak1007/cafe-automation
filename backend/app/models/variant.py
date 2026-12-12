from sqlalchemy import Boolean, ForeignKey, Numeric, String, UniqueConstraint
from app.extensions import db


class ItemVariant(db.Model):
    __tablename__ = "item_variants"
    __table_args__ = (
        UniqueConstraint("item_id", "label", name="uq_item_variants_item_label"),
    )

    variant_id = db.Column(db.Integer, primary_key=True)
    item_id = db.Column(
        db.Integer,
        ForeignKey("menu_items.item_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    label = db.Column(String(100), nullable=False)
    price = db.Column(Numeric(10, 2), nullable=False)
    is_default = db.Column(Boolean, nullable=False, default=False, server_default=db.false())

    menu_item = db.relationship("MenuItem", back_populates="variants")

    def to_dict(self) -> dict:
        return {
            "variant_id": self.variant_id,
            "item_id": self.item_id,
            "label": self.label,
            "price": float(self.price) if self.price is not None else 0.0,
            "is_default": self.is_default,
        }
