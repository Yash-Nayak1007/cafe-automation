from tests.conftest import auth_headers, register_cafe_owner


def _create_cafe_staff(client, owner_token: str, prefix: str = "/owner"):
    res_mgr = client.post(
        f"{prefix}/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Maya Manager",
            "email": "maya@demo.test",
            "password": "Password@123",
            "role": "manager",
        },
    )
    assert res_mgr.status_code == 201, res_mgr.get_json()

    res_staff = client.post(
        f"{prefix}/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Sam Kitchen",
            "email": "sam@demo.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert res_staff.status_code == 201, res_staff.get_json()

    mgr_token = client.post(
        "/auth/login",
        json={"email": "maya@demo.test", "password": "Password@123"},
    ).get_json()["access_token"]
    staff_token = client.post(
        "/auth/login",
        json={"email": "sam@demo.test", "password": "Password@123"},
    ).get_json()["access_token"]
    return mgr_token, staff_token


def test_cafe_tables_crud_bulk_qr_urls_and_role_permissions(client):
    reg = register_cafe_owner(client)
    owner_token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]
    mgr_token, staff_token = _create_cafe_staff(client, owner_token)

    # Kitchen staff can read tables but cannot mutate them
    res_staff_read = client.get("/manager/tables", headers=auth_headers(staff_token))
    assert res_staff_read.status_code == 200
    assert res_staff_read.get_json()["total"] == 0

    res_staff_create = client.post(
        "/manager/tables",
        headers=auth_headers(staff_token),
        json={"table_no": "1"},
    )
    assert res_staff_create.status_code == 403

    # Owner creates a single table and gets formatted QR URL
    res_create = client.post(
        "/owner/tables",
        headers=auth_headers(owner_token),
        json={"table_no": "3", "label": "Window Booth", "capacity": 4},
    )
    assert res_create.status_code == 201, res_create.get_json()
    t3 = res_create.get_json()["table"]
    assert t3["table_no"] == "3"
    assert t3["qr_url"] == f"http://localhost:5173/c/{cafe_id}/menu?table=3"

    # Duplicate table conflicts (409)
    res_dup = client.post(
        "/manager/tables",
        headers=auth_headers(mgr_token),
        json={"table_no": "3"},
    )
    assert res_dup.status_code == 409

    # Manager bulk creates tables 1..5, skipping already-existing 3
    res_bulk = client.post(
        "/manager/tables/bulk",
        headers=auth_headers(mgr_token),
        json={"start_no": 1, "end_no": 5},
    )
    assert res_bulk.status_code == 201, res_bulk.get_json()
    bulk_data = res_bulk.get_json()
    assert bulk_data["created_count"] == 4
    assert bulk_data["skipped"] == ["3"]

    # Disable table 3 via PATCH and verify customer endpoint flags table_valid=False
    res_disable = client.patch(
        f"/owner/tables/{t3['table_id']}",
        headers=auth_headers(owner_token),
        json={"is_active": False},
    )
    assert res_disable.status_code == 200
    assert res_disable.get_json()["table"]["is_active"] is False

    res_pub_invalid = client.get(f"/customer/cafes/{cafe_id}?table=3")
    assert res_pub_invalid.status_code == 200
    assert res_pub_invalid.get_json()["cafe"]["table_valid"] is False

    res_pub_valid = client.get(f"/customer/cafes/{cafe_id}?table=2")
    assert res_pub_valid.status_code == 200
    assert res_pub_valid.get_json()["cafe"]["table_valid"] is True

    # Delete table via manager
    res_del = client.delete(
        f"/manager/tables/{t3['table_id']}",
        headers=auth_headers(mgr_token),
    )
    assert res_del.status_code == 200

    # Cross-cafe isolation: second cafe cannot access first cafe's tables
    reg2 = register_cafe_owner(
        client, cafe_name="Second Cafe", email="owner2@demo.test", slug="second-cafe"
    )
    other_tables = client.get(
        "/owner/tables", headers=auth_headers(reg2["access_token"])
    ).get_json()["tables"]
    assert other_tables == []


def test_qr_table_number_attached_to_customer_order_and_inactive_cafe_handled(client):
    reg = register_cafe_owner(client)
    owner_token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    cat_id = client.post(
        "/owner/categories",
        headers=auth_headers(owner_token),
        json={"name": "Espresso Bar"},
    ).get_json()["category"]["category_id"]

    item_id = client.post(
        "/owner/menu-items",
        headers=auth_headers(owner_token),
        json={"category_id": cat_id, "name": "Latte", "base_price": 180.0, "is_veg": True},
    ).get_json()["menu_item"]["item_id"]

    # Place customer order from scanned table 3
    res_order = client.post(
        f"/customer/cafes/{cafe_id}/orders",
        json={
            "table_no": "3",
            "customer_name": "QR Guest",
            "customer_phone": "9998887776",
            "payment_method": "cash",
            "items": [{"item_id": item_id, "quantity": 2}],
        },
    )
    assert res_order.status_code == 201, res_order.get_json()
    order = res_order.get_json()["order"]
    assert order["table_no"] == "3"
    assert order["total"] == 378.0  # 360 + 5% tax (18.0)

    # Inactive cafe returns 404 to public QR scanner
    res_deact = client.patch(
        "/owner/cafe",
        headers=auth_headers(owner_token),
        json={"is_active": False},
    )
    assert res_deact.status_code == 200

    res_inactive = client.get(f"/customer/cafes/{cafe_id}/menu")
    assert res_inactive.status_code == 404
