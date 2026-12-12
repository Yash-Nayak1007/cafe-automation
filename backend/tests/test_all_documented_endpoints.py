from tests.conftest import auth_headers, register_cafe_owner


def test_every_documented_route_is_mounted(app):
    """Verify every method+path from the API endpoint spec exists in app.url_map."""
    registered = {
        (rule.rule, method)
        for rule in app.url_map.iter_rules()
        for method in rule.methods
        if method not in ("HEAD", "OPTIONS")
    }

    expected = {
        # 1. System Health
        ("/health", "GET"),
        # 2. Authentication
        ("/auth/register", "POST"),
        ("/auth/login", "POST"),
        ("/auth/me", "GET"),
        ("/auth/change-password", "POST"),
        ("/auth/refresh", "POST"),
        # 3. Admin
        ("/admin/register", "POST"),
        ("/admin/login", "POST"),
        ("/admin/me", "GET"),
        ("/admin/change-password", "POST"),
        ("/admin/cafe", "GET"),
        ("/admin/cafe", "PATCH"),
        ("/admin/users", "GET"),
        ("/admin/users", "POST"),
        ("/admin/users/<int:user_id>", "GET"),
        ("/admin/users/<int:user_id>", "PATCH"),
        ("/admin/users/<int:user_id>", "DELETE"),
        # 4. Owner-specific
        ("/owner/dashboard", "GET"),
        ("/owner/analytics/top-items", "GET"),
        ("/owner/discounts", "GET"),
        ("/owner/discounts", "POST"),
        ("/owner/discounts/<int:discount_id>", "GET"),
        ("/owner/discounts/<int:discount_id>", "PATCH"),
        ("/owner/discounts/<int:discount_id>", "DELETE"),
        ("/owner/register", "POST"),
        ("/owner/login", "POST"),
        ("/owner/me", "GET"),
        ("/owner/change-password", "POST"),
        ("/owner/cafe", "GET"),
        ("/owner/cafe", "PATCH"),
        ("/owner/staff", "GET"),
        ("/owner/staff", "POST"),
        ("/owner/staff/<int:user_id>", "GET"),
        ("/owner/staff/<int:user_id>", "PATCH"),
        ("/owner/staff/<int:user_id>", "DELETE"),
        # 5. Manager-specific
        ("/manager/shift-summary", "GET"),
        ("/manager/orders/queue", "GET"),
        ("/manager/staff/<int:user_id>/active", "PATCH"),
        ("/manager/login", "POST"),
        ("/manager/me", "GET"),
        ("/manager/change-password", "POST"),
        ("/manager/cafe", "GET"),
        ("/manager/staff", "GET"),
        ("/manager/staff/<int:user_id>", "GET"),
        ("/manager/discounts", "GET"),
        ("/manager/discounts", "POST"),
        ("/manager/discounts/<int:discount_id>", "GET"),
        ("/manager/discounts/<int:discount_id>", "PATCH"),
        # 6. Customer
        ("/customer/cafes", "GET"),
        ("/customer/cafes/<int:cafe_id>", "GET"),
        ("/customer/cafes/<int:cafe_id>/menu", "GET"),
        ("/customer/cafes/<int:cafe_id>/items/<int:item_id>", "GET"),
        ("/customer/cafes/<int:cafe_id>/orders/quote", "POST"),
        ("/customer/cafes/<int:cafe_id>/orders", "POST"),
        ("/customer/orders", "POST"),
        ("/customer/cafes/<int:cafe_id>/orders", "GET"),
        ("/customer/cafes/<int:cafe_id>/orders/<int:order_id>", "GET"),
        ("/customer/cafes/<int:cafe_id>/orders/<int:order_id>/cancel", "POST"),
        # Payment gateway additions
        ("/customer/cafes/<int:cafe_id>/payments/razorpay/order", "POST"),
        ("/customer/cafes/<int:cafe_id>/payments/razorpay/verify", "POST"),
    }

    shared_suffixes = [
        ("/categories", "GET"),
        ("/categories", "POST"),
        ("/categories/reorder", "PATCH"),
        ("/categories/<int:category_id>", "GET"),
        ("/categories/<int:category_id>", "PATCH"),
        ("/categories/<int:category_id>", "DELETE"),
        ("/menu-items", "GET"),
        ("/menu-items", "POST"),
        ("/menu-items/<int:item_id>", "GET"),
        ("/menu-items/<int:item_id>", "PATCH"),
        ("/menu-items/<int:item_id>/availability", "PATCH"),
        ("/menu-items/<int:item_id>", "DELETE"),
        ("/menu-items/<int:item_id>/variants", "GET"),
        ("/menu-items/<int:item_id>/variants", "POST"),
        ("/menu-items/<int:item_id>/variants", "PUT"),
        ("/menu-items/<int:item_id>/variants/<int:variant_id>", "PATCH"),
        ("/menu-items/<int:item_id>/variants/<int:variant_id>", "DELETE"),
        ("/addon-groups", "GET"),
        ("/addon-groups", "POST"),
        ("/addon-groups/<int:group_id>", "GET"),
        ("/addon-groups/<int:group_id>", "PATCH"),
        ("/addon-groups/<int:group_id>", "DELETE"),
        ("/addon-groups/<int:group_id>/addons", "POST"),
        ("/addons/<int:addon_id>", "PATCH"),
        ("/addons/<int:addon_id>/availability", "PATCH"),
        ("/addons/<int:addon_id>", "DELETE"),
        ("/menu-items/<int:item_id>/addon-groups", "PUT"),
        ("/orders", "GET"),
        ("/orders/<int:order_id>", "GET"),
        ("/orders/<int:order_id>", "PATCH"),
        ("/orders/<int:order_id>/status", "PATCH"),
        ("/orders/<int:order_id>/payment", "PATCH"),
        ("/orders/<int:order_id>/cancel", "POST"),
    ]
    for prefix in ("/admin", "/owner", "/manager"):
        for suffix, method in shared_suffixes:
            expected.add((f"{prefix}{suffix}", method))

    missing = expected - registered
    assert not missing, f"Missing routes: {sorted(missing)}"

    # Also ensure manager does NOT expose restricted write routes
    assert ("/manager/register", "POST") not in registered
    assert ("/manager/cafe", "PATCH") not in registered
    assert ("/manager/staff", "POST") not in registered
    assert ("/manager/discounts/<int:discount_id>", "DELETE") not in registered


def test_cors_header_for_frontend_origin(client):
    res = client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert res.status_code == 200
    assert res.headers.get("Access-Control-Allow-Origin") == "http://localhost:5173"
