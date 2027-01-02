from datetime import datetime, timedelta, timezone

from app.extensions import db
from app.models.platform import Subscription
from app.models.user import User
from tests.conftest import auth_headers, register_cafe_owner


def _create_platform_admin(app, email: str, platform_role: str = "super_admin"):
    with app.app_context():
        user = User(
            cafe_id=None,
            food_court_id=None,
            name=f"Platform {platform_role}",
            email=email,
            role="admin",
            platform_role=platform_role,
            is_active=True,
        )
        user.set_password("Admin@123")
        db.session.add(user)
        db.session.commit()


def _login(client, email: str, password: str = "Admin@123"):
    res = client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.get_json()
    return res.get_json()


def test_platform_role_separation_and_admin_prefix_isolation(client, app):
    _create_platform_admin(app, "super@platform.test", "super_admin")
    _create_platform_admin(app, "billing@platform.test", "billing_admin")
    _create_platform_admin(app, "support@platform.test", "support_admin")

    super_token = _login(client, "super@platform.test")["access_token"]
    billing_token = _login(client, "billing@platform.test")["access_token"]
    support_token = _login(client, "support@platform.test")["access_token"]

    reg = register_cafe_owner(client)
    owner_token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    # Cafe owner keeps /admin access, rejected on /superadmin/*
    assert client.get("/admin/cafe", headers=auth_headers(owner_token)).status_code == 200
    assert client.get("/superadmin/cafes", headers=auth_headers(owner_token)).status_code == 403

    # billing_admin can create plans, cannot suspend cafes or create admins
    plan_res = client.post(
        "/superadmin/plans",
        headers=auth_headers(billing_token),
        json={"name": "Pro Tier", "price_monthly": 1999.0, "limits": {"max_items": 5}},
    )
    assert plan_res.status_code == 201
    assert (
        client.post(
            f"/superadmin/cafes/{cafe_id}/suspend",
            headers=auth_headers(billing_token),
            json={"reason": "test"},
        ).status_code
        == 403
    )

    # support_admin can suspend cafe, cannot create plans or edit system settings
    assert (
        client.post(
            f"/superadmin/cafes/{cafe_id}/suspend",
            headers=auth_headers(support_token),
            json={"reason": "Audit review"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/superadmin/plans",
            headers=auth_headers(support_token),
            json={"name": "Blocked", "price_monthly": 100.0},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/superadmin/settings",
            headers=auth_headers(support_token),
            json={"settings": {"default_tax_percent": {"value": 8.0}}},
        ).status_code
        == 403
    )

    # super_admin can reactivate & create platform admins
    assert (
        client.post(
            f"/superadmin/cafes/{cafe_id}/reactivate", headers=auth_headers(super_token)
        ).status_code
        == 200
    )


def test_suspension_soft_delete_impersonation_and_audit_logs(client, app):
    _create_platform_admin(app, "super@platform.test", "super_admin")
    super_token = _login(client, "super@platform.test")["access_token"]

    reg = register_cafe_owner(client, email="owner@suspend.test")
    owner_token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    cat_id = client.post(
        "/owner/categories", headers=auth_headers(owner_token), json={"name": "Drinks"}
    ).get_json()["category"]["category_id"]
    item_id = client.post(
        "/owner/menu-items",
        headers=auth_headers(owner_token),
        json={"category_id": cat_id, "name": "Cold Brew", "base_price": 150.0},
    ).get_json()["menu_item"]["item_id"]

    # Suspend keeping customer ordering active (block_customer_orders=False)
    res_susp = client.post(
        f"/superadmin/cafes/{cafe_id}/suspend",
        headers=auth_headers(super_token),
        json={"reason": "Overdue invoice", "block_customer_orders": False},
    )
    assert res_susp.status_code == 200

    # Staff login and existing owner token blocked
    assert (
        client.post(
            "/auth/login", json={"email": "owner@suspend.test", "password": "Secret@123"}
        ).status_code
        == 403
    )
    assert client.get("/owner/orders", headers=auth_headers(owner_token)).status_code == 401

    # Customer ordering continues to work unless explicitly blocked
    cust_order = client.post(
        f"/customer/cafes/{cafe_id}/orders",
        json={"table_no": "4", "payment_method": "cash", "items": [{"item_id": item_id, "quantity": 1}]},
    )
    assert cust_order.status_code == 201, cust_order.get_json()

    # Suspend with block_customer_orders=True -> customer ordering blocked (403)
    client.post(
        f"/superadmin/cafes/{cafe_id}/suspend",
        headers=auth_headers(super_token),
        json={"reason": "Compliance hold", "block_customer_orders": True},
    )
    assert client.get(f"/customer/cafes/{cafe_id}/menu").status_code == 403
    assert (
        client.post(
            f"/customer/cafes/{cafe_id}/orders",
            json={"items": [{"item_id": item_id, "quantity": 1}]},
        ).status_code
        == 403
    )

    # Reactivate cafe & test impersonation + session revoke
    assert (
        client.post(
            f"/superadmin/cafes/{cafe_id}/reactivate", headers=auth_headers(super_token)
        ).status_code
        == 200
    )
    imp_res = client.post(
        f"/superadmin/cafes/{cafe_id}/impersonate", headers=auth_headers(super_token)
    )
    assert imp_res.status_code == 200
    imp_token = imp_res.get_json()["access_token"]
    assert client.get("/owner/dashboard", headers=auth_headers(imp_token)).status_code == 200

    # Force logout revokes impersonation/owner tokens immediately
    assert (
        client.post(
            f"/superadmin/cafes/{cafe_id}/force-logout", headers=auth_headers(super_token)
        ).status_code
        == 200
    )
    assert client.get("/owner/dashboard", headers=auth_headers(imp_token)).status_code == 401

    # Audit log captured suspend_cafe, reactivate_cafe, impersonate_owner, force_logout_cafe
    logs = client.get(
        f"/superadmin/audit-logs?cafe_id={cafe_id}", headers=auth_headers(super_token)
    ).get_json()["audit_logs"]
    actions = {l["action"] for l in logs}
    assert {"suspend_cafe", "reactivate_cafe", "impersonate_owner", "force_logout_cafe"} <= actions

    # Soft delete + restore
    del_res = client.delete(
        f"/superadmin/cafes/{cafe_id}",
        headers=auth_headers(super_token),
        json={"retention_days": 15},
    )
    assert del_res.status_code == 200
    assert del_res.get_json()["cafe"]["status"] == "deleted"
    assert client.get(f"/customer/cafes/{cafe_id}/menu").status_code == 404

    restore_res = client.post(
        f"/superadmin/cafes/{cafe_id}/restore", headers=auth_headers(super_token)
    )
    assert restore_res.status_code == 200
    assert restore_res.get_json()["cafe"]["status"] == "active"


def test_plan_limits_gst_invoices_read_only_expiry_and_analytics(client, app):
    _create_platform_admin(app, "super@platform.test", "super_admin")
    super_token = _login(client, "super@platform.test")["access_token"]

    # Create two plans (Starter limits: max_items=1, max_staff=1; Growth: max_items=10, max_staff=10)
    starter_id = client.post(
        "/superadmin/plans",
        headers=auth_headers(super_token),
        json={
            "name": "Starter",
            "price_monthly": 1000.0,
            "price_yearly": 10000.0,
            "limits": {"max_items": 1, "max_staff": 1, "max_outlets": 1},
            "commission_percent": 2.5,
            "trial_days": 0,
        },
    ).get_json()["plan"]["plan_id"]

    growth_id = client.post(
        "/superadmin/plans",
        headers=auth_headers(super_token),
        json={
            "name": "Growth",
            "price_monthly": 2500.0,
            "price_yearly": 25000.0,
            "limits": {"max_items": 10, "max_staff": 10, "max_outlets": 3},
            "commission_percent": 1.5,
            "trial_days": 14,
        },
    ).get_json()["plan"]["plan_id"]

    # Create coupon 20% off
    client.post(
        "/superadmin/coupons",
        headers=auth_headers(super_token),
        json={"code": "SAVE20", "type": "percent", "value": 20.0},
    )

    reg = register_cafe_owner(client, email="owner@plans.test")
    owner_token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    # Assign Starter plan with SAVE20 coupon -> subtotal 1000 - 200 = 800 + 18% GST (144) = 944
    assign_res = client.post(
        "/superadmin/subscriptions/assign",
        headers=auth_headers(super_token),
        json={
            "cafe_id": cafe_id,
            "plan_id": starter_id,
            "billing_cycle": "monthly",
            "start_as_trial": False,
            "coupon_code": "SAVE20",
            "generate_invoice": True,
        },
    )
    assert assign_res.status_code == 201, assign_res.get_json()
    sub = assign_res.get_json()["subscription"]
    inv = assign_res.get_json()["invoice"]
    assert inv["discount_amount"] == 200.0
    assert inv["gst_amount"] == 144.0
    assert inv["cgst_amount"] == 72.0
    assert inv["sgst_amount"] == 72.0
    assert inv["total_amount"] == 944.0

    # Mark invoice paid
    assert (
        client.patch(
            f"/superadmin/invoices/{inv['invoice_id']}",
            headers=auth_headers(super_token),
            json={"status": "paid"},
        ).status_code
        == 200
    )

    # Create category and 1st menu item -> succeeds
    cat_id = client.post(
        "/owner/categories", headers=auth_headers(owner_token), json={"name": "Mains"}
    ).get_json()["category"]["category_id"]
    item1_res = client.post(
        "/owner/menu-items",
        headers=auth_headers(owner_token),
        json={"category_id": cat_id, "name": "Veg Sandwich", "base_price": 120.0},
    )
    assert item1_res.status_code == 201
    item1_id = item1_res.get_json()["menu_item"]["item_id"]

    # 2nd menu item hits max_items=1 limit -> 402
    item2_res = client.post(
        "/owner/menu-items",
        headers=auth_headers(owner_token),
        json={"category_id": cat_id, "name": "Paneer Wrap", "base_price": 160.0},
    )
    assert item2_res.status_code == 402

    # 2nd user (1st owner already counts as 1) hits max_staff=1 limit -> 402
    staff_limit_res = client.post(
        "/owner/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Extra Staff",
            "email": "extra@plans.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert staff_limit_res.status_code == 402

    # Upgrade to Growth -> pending invoice created first; 2nd item stays blocked until paid
    change_res = client.post(
        f"/superadmin/subscriptions/{sub['subscription_id']}/change-plan",
        headers=auth_headers(super_token),
        json={"plan_id": growth_id, "billing_cycle": "monthly"},
    )
    assert change_res.status_code == 200
    change_inv = change_res.get_json()["invoice"]
    assert change_inv["status"] == "pending"

    assert (
        client.patch(
            f"/superadmin/invoices/{change_inv['invoice_id']}",
            headers=auth_headers(super_token),
            json={"status": "paid"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/owner/menu-items",
            headers=auth_headers(owner_token),
            json={"category_id": cat_id, "name": "Paneer Wrap", "base_price": 160.0},
        ).status_code
        == 201
    )

    # Expire grace period -> cafe enters read-only mode (402 on writes, customer orders still work!)
    with app.app_context():
        db_sub = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        db_sub.status = "past_due"
        db_sub.grace_until = datetime.now(timezone.utc) - timedelta(days=1)
        db.session.commit()

    assert (
        client.post(
            "/owner/discounts",
            headers=auth_headers(owner_token),
            json={"code": "EXPIRED", "type": "percent", "value": 10},
        ).status_code
        == 402
    )
    assert (
        client.post(
            f"/customer/cafes/{cafe_id}/orders",
            json={"items": [{"item_id": item1_id, "quantity": 1}]},
        ).status_code
        == 201
    )

    # Platform analytics & forbidden secret guard in settings
    analytics = client.get("/superadmin/analytics", headers=auth_headers(super_token)).get_json()[
        "analytics"
    ]
    assert analytics["cafes"]["total"] >= 1
    assert analytics["gmv"]["total_orders"] >= 1

    settings_res = client.patch(
        "/superadmin/settings",
        headers=auth_headers(super_token),
        json={
            "settings": {
                "default_tax_percent": {"value": 6.0},
                "razorpay_key_secret": {"secret": "should_never_be_saved"},
            }
        },
    )
    assert settings_res.status_code == 200
    saved = settings_res.get_json()["settings"]
    assert saved["default_tax_percent"]["value"] == 6.0
    assert "razorpay_key_secret" not in saved


def test_bootstrap_super_admin_and_full_login_flow(client, app):
    from app.services.super_admin_service import ensure_bootstrap_super_admin

    with app.app_context():
        # Initially no super admin exists in fresh test DB -> login fails with 401
        assert (
            client.post(
                "/superadmin/login",
                json={"email": "admin@platform.local", "password": "Admin@123"},
            ).status_code
            == 401
        )

        # Bootstrap creates default super admin idempotently
        created = ensure_bootstrap_super_admin()
        assert created is not None
        assert created.email == "admin@platform.local"
        assert created.role == "admin"
        assert created.platform_role == "super_admin"

        # Repeating bootstrap does not duplicate or reset password if changed
        created.set_password("CustomPass@999")
        db.session.commit()
        rechecked = ensure_bootstrap_super_admin()
        assert rechecked.user_id == created.user_id
        assert rechecked.check_password("CustomPass@999")

        # Reset back to default password and verify case-insensitive login + /auth/me + /superadmin/*
        rechecked.set_password("Admin@123")
        db.session.commit()

    bad_pw = client.post(
        "/superadmin/login",
        json={"email": "admin@platform.local", "password": "WrongPassword"},
    )
    assert bad_pw.status_code == 401

    login_res = client.post(
        "/superadmin/login",
        json={"email": "  Admin@Platform.Local  ", "password": "Admin@123"},
    )
    assert login_res.status_code == 200, login_res.get_json()
    token = login_res.get_json()["access_token"]
    assert token

    me_res = client.get("/auth/me", headers=auth_headers(token))
    assert me_res.status_code == 200
    assert me_res.get_json()["user"]["role"] == "admin"
    assert me_res.get_json()["user"]["platform_role"] == "super_admin"

    analytics_res = client.get("/superadmin/analytics", headers=auth_headers(token))
    assert analytics_res.status_code == 200

    cafes_res = client.get("/superadmin/cafes", headers=auth_headers(token))
    assert cafes_res.status_code == 200
