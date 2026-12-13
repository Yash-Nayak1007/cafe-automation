from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from app import create_app
from app.extensions import db
from app.models.addon import Addon, AddonGroup
from app.models.cafe import Cafe
from app.models.cafe_table import CafeTable
from app.models.category import Category
from app.models.discount import Discount
from app.models.food_court import FoodCourt, FoodCourtTable
from app.models.menu_item import MenuItem
from app.models.platform import Plan, PlatformSetting, Subscription
from app.models.user import User
from app.models.variant import ItemVariant


def _ensure_plans() -> list[Plan]:
    now = datetime.now(timezone.utc)
    plan_specs = [
        {
            "name": "Starter",
            "slug": "starter",
            "description": "Ideal for single-outlet cafes starting QR table ordering.",
            "price_monthly": Decimal("999.00"),
            "price_yearly": Decimal("9990.00"),
            "limits": {"max_items": 25, "max_staff": 5, "max_outlets": 1},
            "feature_flags": {"qr_ordering": True, "discounts": True, "analytics": True, "food_court": False},
            "trial_days": 14,
            "commission_percent": Decimal("2.00"),
        },
        {
            "name": "Growth",
            "slug": "growth",
            "description": "Higher catalog and staff limits with advanced cafe analytics.",
            "price_monthly": Decimal("2499.00"),
            "price_yearly": Decimal("24990.00"),
            "limits": {"max_items": 100, "max_staff": 20, "max_outlets": 3},
            "feature_flags": {"qr_ordering": True, "discounts": True, "analytics": True, "food_court": True},
            "trial_days": 14,
            "commission_percent": Decimal("1.50"),
        },
        {
            "name": "Enterprise",
            "slug": "enterprise",
            "description": "Unlimited catalog and staff for high-volume chains & food courts.",
            "price_monthly": Decimal("5999.00"),
            "price_yearly": Decimal("59990.00"),
            "limits": {"max_items": 1000, "max_staff": 200, "max_outlets": 25},
            "feature_flags": {"qr_ordering": True, "discounts": True, "analytics": True, "food_court": True},
            "trial_days": 30,
            "commission_percent": Decimal("1.00"),
        },
    ]

    plans = []
    for spec in plan_specs:
        plan = Plan.query.filter_by(slug=spec["slug"]).first()
        if plan is None:
            plan = Plan(**spec, is_active=True, created_at=now)
            db.session.add(plan)
            db.session.flush()
        plans.append(plan)
    return plans


def _ensure_super_admin() -> User:
    admin = User.query.filter_by(email="admin@platform.local").first()
    if admin is None:
        admin = User(
            cafe_id=None,
            food_court_id=None,
            name="Platform Super Admin",
            email="admin@platform.local",
            role="admin",
            platform_role="super_admin",
            is_active=True,
        )
        admin.set_password("Admin@123")
        db.session.add(admin)
        db.session.flush()
    return admin


def _ensure_cafe_tables(cafe: Cafe, count: int = 10) -> None:
    existing = {t.table_no for t in CafeTable.query.filter_by(cafe_id=cafe.cafe_id).all()}
    for num in range(1, count + 1):
        t_no = str(num)
        if t_no not in existing:
            db.session.add(
                CafeTable(
                    cafe_id=cafe.cafe_id,
                    table_no=t_no,
                    label=f"Table {t_no}",
                    capacity=4,
                    is_active=True,
                )
            )


def _ensure_demo_cafe(growth_plan: Plan) -> Cafe:
    cafe = Cafe.query.filter_by(slug="brew-haven-cafe").first()
    if cafe is None:
        cafe = Cafe(
            name="Brew Haven Cafe",
            slug="brew-haven-cafe",
            owner_name="Aarav Sharma",
            phone="+91-9876543210",
            email="hello@brewhaven.local",
            address="42 MG Road, Indiranagar, Bengaluru 560038",
            cuisine="Specialty Coffee & Bakery",
            currency="INR",
            tax_percent=Decimal("5.00"),
            is_active=True,
            is_open=True,
            status="active",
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

    _ensure_cafe_tables(cafe, 10)
    if Subscription.query.filter_by(cafe_id=cafe.cafe_id).first() is None:
        now = datetime.now(timezone.utc)
        db.session.add(
            Subscription(
                cafe_id=cafe.cafe_id,
                plan_id=growth_plan.plan_id,
                billing_cycle="monthly",
                status="active",
                current_period_start=now,
                current_period_end=now + timedelta(days=30),
                commission_percent=growth_plan.commission_percent,
            )
        )
    return cafe


def _ensure_food_court(growth_plan: Plan) -> FoodCourt:
    fc = FoodCourt.query.filter_by(slug="metro-spice-food-court").first()
    if fc is None:
        fc = FoodCourt(
            name="Metro Spice Food Court",
            slug="metro-spice-food-court",
            address="Level 3, Metro Central Mall, MG Road, Bengaluru",
            contact_phone="+91-80-44556677",
            contact_email="desk@metrofc.local",
            is_active=True,
        )
        db.session.add(fc)
        db.session.flush()

    existing_fc_tables = {
        t.table_no for t in FoodCourtTable.query.filter_by(food_court_id=fc.food_court_id).all()
    }
    for num in range(1, 11):
        t_no = str(num)
        if t_no not in existing_fc_tables:
            db.session.add(
                FoodCourtTable(
                    food_court_id=fc.food_court_id,
                    table_no=t_no,
                    label=f"Court Table {t_no}",
                    is_active=True,
                )
            )

    fc_mgr = User.query.filter_by(email="fcmanager@metrofc.local").first()
    if fc_mgr is None:
        fc_mgr = User(
            cafe_id=None,
            food_court_id=fc.food_court_id,
            name="Kavya Reddy",
            email="fcmanager@metrofc.local",
            role="food_court_manager",
            is_active=True,
        )
        fc_mgr.set_password("FcManager@123")
        db.session.add(fc_mgr)

    stalls_spec = [
        {
            "name": "Chai & Samosa Express",
            "slug": "chai-samosa-express",
            "owner_name": "Vikram Joshi",
            "owner_email": "stall1@metrofc.local",
            "staff_email": "kitchen1@metrofc.local",
            "cuisine": "Chai & Street Snacks",
            "categories": [
                (
                    "Chai & Coolers",
                    [
                        ("Masala Cutting Chai", "Spiced Assam tea brewed with ginger and cardamom.", Decimal("45.00"), True, [("Regular", Decimal("45.00"), True), ("Kulhad Large", Decimal("65.00"), False)]),
                        ("Kesar Badam Lassi", "Chilled yogurt lassi topped with saffron and almonds.", Decimal("110.00"), True, []),
                    ],
                ),
                (
                    "Hot Snacks",
                    [
                        ("Punjabi Samosa (2 pcs)", "Crispy golden samosas with mint and tamarind chutney.", Decimal("70.00"), True, []),
                        ("Bun Maska & Jam", "Warm toasted sweet bun with whipped butter.", Decimal("60.00"), True, []),
                    ],
                ),
            ],
        },
        {
            "name": "Bombay Burger Co.",
            "slug": "bombay-burger-co",
            "owner_name": "Neha Kapoor",
            "owner_email": "stall2@metrofc.local",
            "staff_email": "kitchen2@metrofc.local",
            "cuisine": "Gourmet Burgers & Fries",
            "categories": [
                (
                    "Burgers",
                    [
                        ("Crispy Paneer Burger", "Spiced cottage cheese patty with chipotle mayo.", Decimal("185.00"), True, [("Single Patty", Decimal("185.00"), True), ("Double Cheese", Decimal("245.00"), False)]),
                        ("Smoked BBQ Chicken Burger", "Char-grilled chicken breast with caramelized onions.", Decimal("230.00"), False, [("Single", Decimal("230.00"), True), ("Meal with Fries", Decimal("310.00"), False)]),
                    ],
                ),
                (
                    "Sides",
                    [
                        ("Peri-Peri Crinkle Fries", "Crispy fries tossed in peri-peri spice.", Decimal("110.00"), True, []),
                    ],
                ),
            ],
        },
        {
            "name": "Noodle Bowl Kitchen",
            "slug": "noodle-bowl-kitchen",
            "owner_name": "Arjun Menon",
            "owner_email": "stall3@metrofc.local",
            "staff_email": "kitchen3@metrofc.local",
            "cuisine": "Asian Wok & Bowls",
            "categories": [
                (
                    "Wok Bowls",
                    [
                        ("Veg Hakka Noodles", "Wok-tossed noodles with crisp bell peppers and soy.", Decimal("170.00"), True, [("Regular Bowl", Decimal("170.00"), True), ("Jumbo Bowl", Decimal("230.00"), False)]),
                        ("Chilli Garlic Chicken Rice Bowl", "Jasmine fried rice with spicy garlic chicken.", Decimal("240.00"), False, []),
                    ],
                ),
                (
                    "Dimsums",
                    [
                        ("Steamed Veg Momos (6 pcs)", "Served with fiery red chilli garlic dip.", Decimal("130.00"), True, []),
                    ],
                ),
            ],
        },
    ]

    now = datetime.now(timezone.utc)
    for spec in stalls_spec:
        stall = Cafe.query.filter_by(slug=spec["slug"]).first()
        if stall is None:
            stall = Cafe(
                food_court_id=fc.food_court_id,
                name=spec["name"],
                slug=spec["slug"],
                owner_name=spec["owner_name"],
                email=spec["owner_email"],
                cuisine=spec["cuisine"],
                currency="INR",
                tax_percent=Decimal("5.00"),
                is_active=True,
                is_open=True,
                status="active",
            )
            db.session.add(stall)
            db.session.flush()

            owner_u = User(
                cafe_id=stall.cafe_id,
                name=spec["owner_name"],
                email=spec["owner_email"],
                role="owner",
                is_active=True,
            )
            owner_u.set_password("Stall@123")
            staff_u = User(
                cafe_id=stall.cafe_id,
                name=f"{spec['name']} Kitchen",
                email=spec["staff_email"],
                role="staff",
                is_active=True,
            )
            staff_u.set_password("Staff@123")
            db.session.add_all([owner_u, staff_u])

            for idx, (cat_name, items_list) in enumerate(spec["categories"], start=1):
                cat = Category(
                    cafe_id=stall.cafe_id,
                    name=cat_name,
                    display_order=idx,
                    is_active=True,
                )
                db.session.add(cat)
                db.session.flush()

                for item_name, desc, price, is_veg, variants in items_list:
                    mi = MenuItem(
                        cafe_id=stall.cafe_id,
                        category_id=cat.category_id,
                        name=item_name,
                        description=desc,
                        base_price=price,
                        is_veg=is_veg,
                        is_available=True,
                        prep_time_min=10,
                    )
                    db.session.add(mi)
                    db.session.flush()
                    for v_label, v_price, is_def in variants:
                        db.session.add(
                            ItemVariant(
                                item_id=mi.item_id,
                                label=v_label,
                                price=v_price,
                                is_default=is_def,
                            )
                        )

            db.session.add(
                Subscription(
                    cafe_id=stall.cafe_id,
                    plan_id=growth_plan.plan_id,
                    billing_cycle="monthly",
                    status="active",
                    current_period_start=now,
                    current_period_end=now + timedelta(days=30),
                    commission_percent=growth_plan.commission_percent,
                )
            )
            _ensure_cafe_tables(stall, 5)
    return fc


def seed_database() -> None:
    """Idempotently populate demo cafe, food court + 3 stalls, plans, tables 1-10, and super admin."""
    plans = _ensure_plans()
    growth_plan = next((p for p in plans if p.slug == "growth"), plans[0])
    _ensure_super_admin()
    cafe = _ensure_demo_cafe(growth_plan)
    fc = _ensure_food_court(growth_plan)

    if PlatformSetting.query.filter_by(setting_key="default_gst_percent").first() is None:
        db.session.add(
            PlatformSetting(setting_key="default_gst_percent", setting_value={"value": 18.0})
        )

    db.session.commit()
    print(
        f"Seed complete: Cafe '{cafe.name}' (id={cafe.cafe_id}), "
        f"Food Court '{fc.name}' (id={fc.food_court_id}), "
        f"{len(plans)} plans, Super Admin 'admin@platform.local'."
    )


if __name__ == "__main__":
    app = create_app()
    with app.app_context():
        seed_database()
