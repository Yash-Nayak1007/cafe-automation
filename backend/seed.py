from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from app import create_app
from app.extensions import db
from app.models.addon import Addon, AddonGroup
from app.models.cafe import Cafe
from app.models.category import Category
from app.models.discount import Discount
from app.models.menu_item import MenuItem
from app.models.user import User
from app.models.variant import ItemVariant


def seed_database() -> None:
    """Idempotently populate demo cafe, users, menu, addons, and discounts."""
    cafe = Cafe.query.filter_by(slug="brew-haven-cafe").first()
    if cafe is not None:
        print(f"Demo cafe '{cafe.name}' (cafe_id={cafe.cafe_id}) already exists. Skipping seed.")
        return

    cafe = Cafe(
        name="Brew Haven Cafe",
        slug="brew-haven-cafe",
        owner_name="Aarav Sharma",
        phone="+91-9876543210",
        email="hello@brewhaven.local",
        address="42 MG Road, Indiranagar, Bengaluru 560038",
        currency="INR",
        tax_percent=Decimal("5.00"),
        is_active=True,
    )
    db.session.add(cafe)
    db.session.flush()

    demo_users = [
        ("Aarav Sharma", "owner@brewhaven.local", "Owner@123", "owner"),
        ("Priya Nair", "manager@brewhaven.local", "Manager@123", "manager"),
        ("Rohan Verma", "staff@brewhaven.local", "Staff@123", "staff"),
    ]
    for name, email, password, role in demo_users:
        user = User(
            cafe_id=cafe.cafe_id,
            name=name,
            email=email,
            role=role,
            is_active=True,
        )
        user.set_password(password)
        db.session.add(user)

    cat_hot = Category(
        cafe_id=cafe.cafe_id, name="Hot Beverages", display_order=1, is_active=True
    )
    cat_cold = Category(
        cafe_id=cafe.cafe_id, name="Cold Beverages", display_order=2, is_active=True
    )
    cat_bakery = Category(
        cafe_id=cafe.cafe_id, name="Bakery & Snacks", display_order=3, is_active=True
    )
    db.session.add_all([cat_hot, cat_cold, cat_bakery])
    db.session.flush()

    grp_milk = AddonGroup(
        cafe_id=cafe.cafe_id, name="Milk Choice", min_select=0, max_select=1
    )
    grp_coffee_extras = AddonGroup(
        cafe_id=cafe.cafe_id, name="Coffee Extras", min_select=0, max_select=3
    )
    grp_bakery = AddonGroup(
        cafe_id=cafe.cafe_id, name="Bakery Toppings", min_select=0, max_select=2
    )
    db.session.add_all([grp_milk, grp_coffee_extras, grp_bakery])
    db.session.flush()

    db.session.add_all(
        [
            Addon(group_id=grp_milk.group_id, name="Oat Milk", price=Decimal("40.00"), is_available=True),
            Addon(group_id=grp_milk.group_id, name="Almond Milk", price=Decimal("45.00"), is_available=True),
            Addon(group_id=grp_milk.group_id, name="Soy Milk", price=Decimal("30.00"), is_available=True),
            Addon(group_id=grp_coffee_extras.group_id, name="Extra Espresso Shot", price=Decimal("50.00"), is_available=True),
            Addon(group_id=grp_coffee_extras.group_id, name="Hazelnut Syrup", price=Decimal("35.00"), is_available=True),
            Addon(group_id=grp_coffee_extras.group_id, name="Whipped Cream", price=Decimal("25.00"), is_available=True),
            Addon(group_id=grp_bakery.group_id, name="Warm Chocolate Drizzle", price=Decimal("20.00"), is_available=True),
            Addon(group_id=grp_bakery.group_id, name="Toasted Almonds", price=Decimal("30.00"), is_available=False),
        ]
    )

    cappuccino = MenuItem(
        cafe_id=cafe.cafe_id,
        category_id=cat_hot.category_id,
        name="Artisan Cappuccino",
        description="Double ristretto topped with velvety steamed micro-foam.",
        base_price=Decimal("160.00"),
        is_veg=True,
        is_available=True,
        prep_time_min=7,
    )
    cold_brew = MenuItem(
        cafe_id=cafe.cafe_id,
        category_id=cat_cold.category_id,
        name="Classic Cold Brew",
        description="18-hour slow-steeped single-origin Arabica served over ice.",
        base_price=Decimal("190.00"),
        is_veg=True,
        is_available=True,
        prep_time_min=5,
    )
    croissant = MenuItem(
        cafe_id=cafe.cafe_id,
        category_id=cat_bakery.category_id,
        name="Butter Croissant",
        description="Flaky French-butter laminated croissant baked fresh daily.",
        base_price=Decimal("140.00"),
        is_veg=True,
        is_available=True,
        prep_time_min=4,
        available_from=time(7, 0),
        available_to=time(23, 0),
    )
    sandwich = MenuItem(
        cafe_id=cafe.cafe_id,
        category_id=cat_bakery.category_id,
        name="Smoked Chicken Sandwich",
        description="Herb-roasted smoked chicken with cheddar on toasted sourdough.",
        base_price=Decimal("260.00"),
        is_veg=False,
        is_available=True,
        prep_time_min=12,
    )
    db.session.add_all([cappuccino, cold_brew, croissant, sandwich])
    db.session.flush()

    db.session.add_all(
        [
            ItemVariant(item_id=cappuccino.item_id, label="Regular (240ml)", price=Decimal("160.00"), is_default=True),
            ItemVariant(item_id=cappuccino.item_id, label="Large (360ml)", price=Decimal("210.00"), is_default=False),
            ItemVariant(item_id=cold_brew.item_id, label="Regular", price=Decimal("190.00"), is_default=True),
            ItemVariant(item_id=cold_brew.item_id, label="Large", price=Decimal("240.00"), is_default=False),
            ItemVariant(item_id=sandwich.item_id, label="Single", price=Decimal("260.00"), is_default=True),
            ItemVariant(item_id=sandwich.item_id, label="Combo with Fries", price=Decimal("340.00"), is_default=False),
        ]
    )

    cappuccino.addon_groups = [grp_milk, grp_coffee_extras]
    cold_brew.addon_groups = [grp_milk, grp_coffee_extras]
    croissant.addon_groups = [grp_bakery]

    now = datetime.now(timezone.utc)
    db.session.add_all(
        [
            Discount(
                cafe_id=cafe.cafe_id,
                code="WELCOME10",
                type="percent",
                value=Decimal("10.00"),
                min_order_amount=Decimal("200.00"),
                max_discount=Decimal("100.00"),
                valid_from=now - timedelta(days=1),
                valid_to=now + timedelta(days=365),
                usage_limit=100,
                used_count=0,
                is_active=True,
            ),
            Discount(
                cafe_id=cafe.cafe_id,
                code="FLAT50",
                type="flat",
                value=Decimal("50.00"),
                min_order_amount=Decimal("300.00"),
                valid_from=now - timedelta(days=1),
                valid_to=now + timedelta(days=365),
                usage_limit=50,
                used_count=0,
                is_active=True,
            ),
        ]
    )

    db.session.commit()
    print("Seeded demo data for 'Brew Haven Cafe' (cafe_id=%d)." % cafe.cafe_id)


if __name__ == "__main__":
    app = create_app()
    with app.app_context():
        seed_database()
