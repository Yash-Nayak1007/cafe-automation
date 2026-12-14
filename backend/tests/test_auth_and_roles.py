from flask_jwt_extended import create_access_token

from app.extensions import db
from app.models.cafe import Cafe
from app.models.user import User
from tests.conftest import auth_headers, register_cafe_owner


def test_health_endpoint(client):
    res = client.get("/health")
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"


def test_register_login_me_refresh_change_password(client):
    reg = register_cafe_owner(client, slug="brew-lab")
    token = reg["access_token"]
    assert reg["user"]["role"] == "owner"
    assert reg["cafe"]["slug"] == "brew-lab"

    # Duplicate email or duplicate slug -> 409
    dup_email = client.post(
        "/auth/register",
        json={
            "cafe_name": "Another Cafe",
            "owner_name": "Bob",
            "email": "alice@demo.test",
            "password": "Password@123",
        },
    )
    assert dup_email.status_code == 409

    dup_slug = client.post(
        "/auth/register",
        json={
            "cafe_name": "Another Cafe",
            "slug": "brew-lab",
            "owner_name": "Bob",
            "email": "bob@demo.test",
            "password": "Password@123",
        },
    )
    assert dup_slug.status_code == 409

    # /auth/me & /auth/refresh
    me_res = client.get("/auth/me", headers=auth_headers(token))
    assert me_res.status_code == 200
    assert me_res.get_json()["user"]["email"] == "alice@demo.test"

    refresh_res = client.post("/auth/refresh", headers=auth_headers(token))
    assert refresh_res.status_code == 200
    fresh_token = refresh_res.get_json()["access_token"]
    assert fresh_token

    # Change password and re-login
    cp_res = client.post(
        "/auth/change-password",
        headers=auth_headers(fresh_token),
        json={"current_password": "Secret@123", "new_password": "NewSecret@123"},
    )
    assert cp_res.status_code == 200

    bad_login = client.post(
        "/auth/login",
        json={"email": "alice@demo.test", "password": "Secret@123"},
    )
    assert bad_login.status_code == 401

    ok_login = client.post(
        "/auth/login",
        json={"email": "alice@demo.test", "password": "NewSecret@123"},
    )
    assert ok_login.status_code == 200
    assert ok_login.get_json()["user"]["cafe_id"] == reg["cafe"]["cafe_id"]


def test_role_restrictions_last_owner_and_cross_tenant_isolation(client):
    cafe_a = register_cafe_owner(
        client, cafe_name="Cafe A", owner_name="Owner A", email="ownera@a.test"
    )
    owner_a_token = cafe_a["access_token"]
    owner_a_id = cafe_a["user"]["user_id"]

    # Create manager and staff in Cafe A
    mgr_res = client.post(
        "/admin/users",
        headers=auth_headers(owner_a_token),
        json={
            "name": "Manager A",
            "email": "managera@a.test",
            "password": "Password@123",
            "role": "manager",
        },
    )
    assert mgr_res.status_code == 201
    mgr_id = mgr_res.get_json()["user"]["user_id"]

    staff_res = client.post(
        "/owner/staff",
        headers=auth_headers(owner_a_token),
        json={
            "name": "Staff A",
            "email": "staffa@a.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert staff_res.status_code == 201
    staff_id = staff_res.get_json()["user"]["user_id"]

    mgr_token = client.post(
        "/manager/login",
        json={"email": "managera@a.test", "password": "Password@123"},
    ).get_json()["access_token"]
    staff_token = client.post(
        "/admin/login",
        json={"email": "staffa@a.test", "password": "Password@123"},
    ).get_json()["access_token"]

    # Last active owner cannot be deleted, deactivated, or demoted
    assert (
        client.delete(
            f"/admin/users/{owner_a_id}", headers=auth_headers(owner_a_token)
        ).status_code
        == 409
    )
    assert (
        client.patch(
            f"/admin/users/{owner_a_id}",
            headers=auth_headers(owner_a_token),
            json={"is_active": False},
        ).status_code
        == 409
    )
    assert (
        client.patch(
            f"/admin/users/{owner_a_id}",
            headers=auth_headers(owner_a_token),
            json={"role": "manager"},
        ).status_code
        == 409
    )

    # Manager cannot update cafe settings or create users
    assert (
        client.patch(
            "/admin/cafe",
            headers=auth_headers(mgr_token),
            json={"name": "Hacked"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/admin/users",
            headers=auth_headers(mgr_token),
            json={
                "name": "X",
                "email": "x@a.test",
                "password": "Password@123",
                "role": "staff",
            },
        ).status_code
        == 403
    )

    # Manager /manager/staff/<id>/active only allowed on staff
    assert (
        client.patch(
            f"/manager/staff/{owner_a_id}/active",
            headers=auth_headers(mgr_token),
            json={"is_active": False},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/manager/staff/{staff_id}/active",
            headers=auth_headers(mgr_token),
            json={"is_active": False},
        ).status_code
        == 200
    )

    # Deactivated staff token is rejected immediately
    assert (
        client.get("/auth/me", headers=auth_headers(staff_token)).status_code == 401
    )

    # Re-activate staff and verify staff role restrictions
    assert (
        client.patch(
            f"/manager/staff/{staff_id}/active",
            headers=auth_headers(mgr_token),
            json={"is_active": True},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/admin/categories",
            headers=auth_headers(staff_token),
            json={"name": "Tea"},
        ).status_code
        == 403
    )
    assert (
        client.get("/owner/dashboard", headers=auth_headers(staff_token)).status_code
        == 403
    )
    assert (
        client.get("/manager/shift-summary", headers=auth_headers(staff_token)).status_code
        == 200
    )

    # Cross-tenant isolation: Cafe B cannot access Cafe A users or categories
    cafe_b = register_cafe_owner(
        client, cafe_name="Cafe B", owner_name="Owner B", email="ownerb@b.test"
    )
    owner_b_token = cafe_b["access_token"]
    assert (
        client.get(
            f"/admin/users/{mgr_id}", headers=auth_headers(owner_b_token)
        ).status_code
        == 404
    )


def test_portal_login_isolation_and_superadmin_role_claim_check(client, app):
    with app.app_context():
        super_user = User(
            cafe_id=None,
            food_court_id=None,
            name="Super Admin",
            email="super@portal.test",
            role="admin",
            platform_role="super_admin",
            is_active=True,
        )
        super_user.set_password("Admin@123")
        db.session.add(super_user)
        db.session.commit()
        super_id = super_user.user_id

    cafe = register_cafe_owner(
        client, cafe_name="Portal Cafe", owner_name="Portal Owner", email="owner@portal.test"
    )
    owner_user_id = cafe["user"]["user_id"]
    cafe_id = cafe["cafe"]["cafe_id"]

    # Superadmin login rejects cafe owner; Owner login rejects superadmin
    assert (
        client.post(
            "/superadmin/login", json={"email": "owner@portal.test", "password": "Secret@123"}
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/owner/login", json={"email": "super@portal.test", "password": "Admin@123"}
        ).status_code
        == 403
    )

    # Standalone cafe owner rejected by /stall/login; accepted once converted to stall
    assert (
        client.post(
            "/stall/login", json={"email": "owner@portal.test", "password": "Secret@123"}
        ).status_code
        == 403
    )
    with app.app_context():
        c = Cafe.query.filter_by(cafe_id=cafe_id).first()
        c.outlet_type = "stall"
        db.session.commit()
    assert (
        client.post(
            "/stall/login", json={"email": "owner@portal.test", "password": "Secret@123"}
        ).status_code
        == 200
    )

    # Superadmin login succeeds and /superadmin/* rejects mismatched role claims even with valid signature
    sa_login = client.post(
        "/superadmin/login", json={"email": "super@portal.test", "password": "Admin@123"}
    )
    assert sa_login.status_code == 200
    sa_token = sa_login.get_json()["access_token"]
    assert client.get("/superadmin/cafes", headers=auth_headers(sa_token)).status_code == 200

    owner_login = client.post(
        "/owner/login", json={"email": "owner@portal.test", "password": "Secret@123"}
    )
    assert owner_login.status_code == 200
    owner_valid_token = owner_login.get_json()["access_token"]
    assert client.get("/superadmin/cafes", headers=auth_headers(owner_valid_token)).status_code == 403

    with app.app_context():
        # Owner user token carrying forged platform_role or mismatched claim cannot access /superadmin/*
        forged_owner_token = create_access_token(
            identity=str(owner_user_id),
            additional_claims={"role": "admin", "platform_role": "super_admin"},
        )
        mismatched_sa_token = create_access_token(
            identity=str(super_id),
            additional_claims={"role": "owner", "platform_role": "super_admin"},
        )
    assert client.get("/superadmin/cafes", headers=auth_headers(forged_owner_token)).status_code == 401
    assert client.get("/superadmin/cafes", headers=auth_headers(mismatched_sa_token)).status_code == 401
