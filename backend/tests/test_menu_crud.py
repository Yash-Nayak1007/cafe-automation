from tests.conftest import auth_headers, register_cafe_owner


def test_category_menu_item_variant_addon_crud_and_rules(client):
    cafe = register_cafe_owner(client)
    owner_token = cafe["access_token"]

    staff_res = client.post(
        "/admin/users",
        headers=auth_headers(owner_token),
        json={
            "name": "Barista",
            "email": "barista@demo.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert staff_res.status_code == 201
    staff_token = client.post(
        "/auth/login", json={"email": "barista@demo.test", "password": "Password@123"}
    ).get_json()["access_token"]

    # Create & reorder categories
    c1 = client.post(
        "/admin/categories",
        headers=auth_headers(owner_token),
        json={"name": "Coffee", "display_order": 2},
    ).get_json()["category"]
    c2 = client.post(
        "/owner/categories",
        headers=auth_headers(owner_token),
        json={"name": "Pastries", "display_order": 1},
    ).get_json()["category"]

    # Duplicate category name -> 409
    assert (
        client.post(
            "/admin/categories",
            headers=auth_headers(owner_token),
            json={"name": "Coffee"},
        ).status_code
        == 409
    )

    reorder = client.patch(
        "/manager/categories/reorder",
        headers=auth_headers(owner_token),
        json={"category_ids": [c1["category_id"], c2["category_id"]]},
    )
    assert reorder.status_code == 200
    assert reorder.get_json()["categories"][0]["name"] == "Coffee"

    # Create menu item
    item_res = client.post(
        "/admin/menu-items",
        headers=auth_headers(owner_token),
        json={
            "category_id": c1["category_id"],
            "name": "Flat White",
            "base_price": 180.0,
            "is_veg": True,
            "available_from": "06:00",
            "available_to": "23:00",
        },
    )
    assert item_res.status_code == 201
    item_id = item_res.get_json()["menu_item"]["item_id"]

    # Duplicate non-deleted lower(name) -> 409
    assert (
        client.post(
            "/admin/menu-items",
            headers=auth_headers(owner_token),
            json={
                "category_id": c1["category_id"],
                "name": "flat white",
                "base_price": 180.0,
            },
        ).status_code
        == 409
    )

    # Cannot delete non-empty category -> 409
    assert (
        client.delete(
            f"/admin/categories/{c1['category_id']}", headers=auth_headers(owner_token)
        ).status_code
        == 409
    )

    # Staff can toggle item availability
    toggle = client.patch(
        f"/admin/menu-items/{item_id}/availability",
        headers=auth_headers(staff_token),
    )
    assert toggle.status_code == 200
    assert toggle.get_json()["menu_item"]["is_available"] is False

    toggle_back = client.patch(
        f"/admin/menu-items/{item_id}/availability",
        headers=auth_headers(staff_token),
        json={"is_available": True},
    )
    assert toggle_back.status_code == 200
    assert toggle_back.get_json()["menu_item"]["is_available"] is True

    # Variants CRUD
    v1 = client.post(
        f"/admin/menu-items/{item_id}/variants",
        headers=auth_headers(owner_token),
        json={"label": "Small", "price": 150, "is_default": True},
    )
    assert v1.status_code == 201
    put_v = client.put(
        f"/admin/menu-items/{item_id}/variants",
        headers=auth_headers(owner_token),
        json={
            "variants": [
                {"label": "Regular", "price": 180, "is_default": True},
                {"label": "Large", "price": 230, "is_default": False},
            ]
        },
    )
    assert put_v.status_code == 200
    assert len(put_v.get_json()["variants"]) == 2

    # Addon groups + addons + staff availability toggle
    grp = client.post(
        "/admin/addon-groups",
        headers=auth_headers(owner_token),
        json={"name": "Milk", "min_select": 1, "max_select": 1},
    ).get_json()["addon_group"]
    addon = client.post(
        f"/admin/addon-groups/{grp['group_id']}/addons",
        headers=auth_headers(owner_token),
        json={"name": "Oat Milk", "price": 40},
    ).get_json()["addon"]

    assert (
        client.patch(
            f"/admin/addons/{addon['addon_id']}/availability",
            headers=auth_headers(staff_token),
            json={"is_available": False},
        ).get_json()["addon"]["is_available"]
        is False
    )

    attach = client.put(
        f"/admin/menu-items/{item_id}/addon-groups",
        headers=auth_headers(owner_token),
        json={"addon_group_ids": [grp["group_id"]]},
    )
    assert attach.status_code == 200
    assert len(attach.get_json()["menu_item"]["addon_groups"]) == 1

    # Soft delete menu item -> allows deleting now-empty category and re-creating same name
    assert (
        client.delete(
            f"/admin/menu-items/{item_id}", headers=auth_headers(owner_token)
        ).status_code
        == 200
    )
    assert (
        client.delete(
            f"/admin/categories/{c1['category_id']}", headers=auth_headers(owner_token)
        ).status_code
        == 200
    )
    recreate = client.post(
        "/admin/menu-items",
        headers=auth_headers(owner_token),
        json={"category_id": c2["category_id"], "name": "Flat White", "base_price": 190},
    )
    assert recreate.status_code == 201
