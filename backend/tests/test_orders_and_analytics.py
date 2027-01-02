from datetime import datetime, time, timedelta, timezone

from app.services.payment_service import PaymentService
from tests.conftest import auth_headers, register_cafe_owner


def _setup_cafe_catalog(client):
    reg = register_cafe_owner(client, tax_percent=5.0)
    token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    cat_active = client.post(
        "/admin/categories",
        headers=auth_headers(token),
        json={"name": "Drinks", "display_order": 1, "is_active": True},
    ).get_json()["category"]
    cat_inactive = client.post(
        "/admin/categories",
        headers=auth_headers(token),
        json={"name": "Secret Menu", "display_order": 2, "is_active": False},
    ).get_json()["category"]

    grp = client.post(
        "/admin/addon-groups",
        headers=auth_headers(token),
        json={"name": "Shots", "min_select": 1, "max_select": 2},
    ).get_json()["addon_group"]
    a_shot = client.post(
        f"/admin/addon-groups/{grp['group_id']}/addons",
        headers=auth_headers(token),
        json={"name": "Espresso Shot", "price": 50.0, "is_available": True},
    ).get_json()["addon"]
    a_syrup = client.post(
        f"/admin/addon-groups/{grp['group_id']}/addons",
        headers=auth_headers(token),
        json={"name": "Vanilla Syrup", "price": 30.0, "is_available": True},
    ).get_json()["addon"]
    a_soldout = client.post(
        f"/admin/addon-groups/{grp['group_id']}/addons",
        headers=auth_headers(token),
        json={"name": "Caramel", "price": 25.0, "is_available": False},
    ).get_json()["addon"]

    latte = client.post(
        "/admin/menu-items",
        headers=auth_headers(token),
        json={
            "category_id": cat_active["category_id"],
            "name": "Cafe Latte",
            "base_price": 150.0,
            "variants": [
                {"label": "Regular", "price": 150.0, "is_default": True},
                {"label": "Large", "price": 200.0, "is_default": False},
            ],
            "addon_group_ids": [grp["group_id"]],
        },
    ).get_json()["menu_item"]

    # Hidden item inside inactive category
    hidden_item = client.post(
        "/admin/menu-items",
        headers=auth_headers(token),
        json={
            "category_id": cat_inactive["category_id"],
            "name": "Hidden Item",
            "base_price": 100.0,
        },
    ).get_json()["menu_item"]

    now = datetime.now(timezone.utc)
    discount = client.post(
        "/owner/discounts",
        headers=auth_headers(token),
        json={
            "code": "SAVE20",
            "type": "percent",
            "value": 20,
            "min_order_amount": 200,
            "max_discount": 60,
            "valid_from": (now - timedelta(hours=1)).isoformat(),
            "valid_to": (now + timedelta(days=1)).isoformat(),
            "usage_limit": 1,
            "is_active": True,
        },
    ).get_json()["discount"]

    return {
        "cafe_id": cafe_id,
        "token": token,
        "latte": latte,
        "hidden_item": hidden_item,
        "a_shot": a_shot,
        "a_syrup": a_syrup,
        "a_soldout": a_soldout,
        "discount": discount,
    }


def test_customer_menu_quote_order_snapshots_and_lifecycle(client, app):
    ctx = _setup_cafe_catalog(client)
    cafe_id = ctx["cafe_id"]
    token = ctx["token"]
    latte = ctx["latte"]
    large_variant = [v for v in latte["variants"] if v["label"] == "Large"][0]

    # Public menu hides inactive category and hidden item
    menu_res = client.get(f"/customer/cafes/{cafe_id}/menu")
    assert menu_res.status_code == 200
    cats = menu_res.get_json()["categories"]
    assert len(cats) == 1
    assert cats[0]["items"][0]["name"] == "Cafe Latte"
    assert (
        client.get(
            f"/customer/cafes/{cafe_id}/items/{ctx['hidden_item']['item_id']}"
        ).status_code
        == 404
    )

    # Addon validation: min_select=1 enforced
    bad_quote = client.post(
        f"/customer/cafes/{cafe_id}/orders/quote",
        json={"items": [{"item_id": latte["item_id"], "variant_id": large_variant["variant_id"], "addon_ids": [], "quantity": 1}]},
    )
    assert bad_quote.status_code == 400

    # Unavailable addon rejected
    soldout_quote = client.post(
        f"/customer/cafes/{cafe_id}/orders/quote",
        json={"items": [{"item_id": latte["item_id"], "addon_ids": [ctx["a_soldout"]["addon_id"]], "quantity": 1}]},
    )
    assert soldout_quote.status_code == 400

    # Quote calculation: (200 + 50) * 2 = 500; 20% = 100 -> capped at 60 -> 440; 5% tax = 22 -> total = 462
    order_payload = {
        "items": [
            {
                "item_id": latte["item_id"],
                "variant_id": large_variant["variant_id"],
                "addon_ids": [ctx["a_shot"]["addon_id"]],
                "quantity": 2,
                "notes": "Extra hot",
            }
        ],
        "discount_code": "save20",
    }
    quote_res = client.post(
        f"/customer/cafes/{cafe_id}/orders/quote", json=order_payload
    )
    assert quote_res.status_code == 200
    q = quote_res.get_json()["quote"]
    assert q["subtotal"] == 500.0
    assert q["discount_amount"] == 60.0
    assert q["tax"] == 22.0
    assert q["total"] == 462.0

    # Place order via /customer/cafes/<id>/orders
    place_payload = {
        **order_payload,
        "table_no": "T5",
        "customer_name": "John",
        "customer_phone": "9998887776",
    }
    order_res = client.post(f"/customer/cafes/{cafe_id}/orders", json=place_payload)
    assert order_res.status_code == 201
    order = order_res.get_json()["order"]
    assert order["total"] == 462.0
    assert order["discount_code"] == "SAVE20"
    assert order["items"][0]["item_name_snapshot"] == "Cafe Latte"
    assert order["items"][0]["variant_snapshot"] == "Large"
    assert order["items"][0]["unit_price_snapshot"] == 200.0
    assert order["items"][0]["addons"][0]["price_snapshot"] == 50.0

    # Usage limit = 1 -> second order with SAVE20 rejected
    second_res = client.post(
        "/customer/orders",
        json={"cafe_id": cafe_id, **place_payload},
    )
    assert second_res.status_code == 400

    # Place second order without discount for queue/cancel/payment tests
    order2_res = client.post(
        "/customer/orders",
        json={
            "cafe_id": cafe_id,
            "table_no": "T5",
            "customer_phone": "9998887776",
            "items": [
                {
                    "item_id": latte["item_id"],
                    "addon_ids": [ctx["a_syrup"]["addon_id"]],
                    "quantity": 1,
                }
            ],
        },
    )
    assert order2_res.status_code == 201
    order2 = order2_res.get_json()["order"]

    # Mutate menu item price & delete variant -> existing order snapshots remain intact
    client.patch(
        f"/admin/menu-items/{latte['item_id']}",
        headers=auth_headers(token),
        json={"name": "Renamed Latte", "base_price": 999.0},
    )
    fetched = client.get(
        f"/customer/cafes/{cafe_id}/orders/{order['order_id']}"
    ).get_json()["order"]
    assert fetched["items"][0]["item_name_snapshot"] == "Cafe Latte"
    assert fetched["items"][0]["unit_price_snapshot"] == 200.0

    # Lookup by phone
    lookup = client.get(
        f"/customer/cafes/{cafe_id}/orders?customer_phone=9998887776"
    )
    assert lookup.status_code == 200
    assert lookup.get_json()["total"] == 2

    # Kitchen queue FIFO oldest first
    queue = client.get("/manager/orders/queue", headers=auth_headers(token))
    assert queue.status_code == 200
    q_ids = [o["order_id"] for o in queue.get_json()["orders"]]
    assert q_ids == [order["order_id"], order2["order_id"]]

    # Invalid jump pending -> served fails (409)
    assert (
        client.patch(
            f"/admin/orders/{order['order_id']}/status",
            headers=auth_headers(token),
            json={"status": "served"},
        ).status_code
        == 409
    )

    # Valid status transitions: pending -> preparing -> ready -> served
    for next_status in ("preparing", "ready", "served"):
        res = client.patch(
            f"/admin/orders/{order['order_id']}/status",
            headers=auth_headers(token),
            json={"status": next_status},
        )
        assert res.status_code == 200
        assert res.get_json()["order"]["status"] == next_status

    # Customer cannot cancel once preparing/served; staff cannot cancel served
    assert (
        client.post(
            f"/customer/cafes/{cafe_id}/orders/{order['order_id']}/cancel"
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/admin/orders/{order['order_id']}/cancel",
            headers=auth_headers(token),
        ).status_code
        == 409
    )

    # Configure & verify this cafe's own Razorpay gateway before online checkout
    cafe_secret = "cafe_secret_orders_123456"
    save_gw = client.put(
        "/owner/payment-gateway",
        headers=auth_headers(token),
        json={
            "key_id": "rzp_test_orderscafe123",
            "key_secret": cafe_secret,
            "is_enabled": True,
        },
    )
    assert save_gw.status_code == 200
    assert (
        client.post("/owner/payment-gateway/test", headers=auth_headers(token)).status_code
        == 200
    )

    # Razorpay payment flow on order2 (mock mode in TestingConfig)
    gw_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/order",
        json={"order_id": order2["order_id"]},
    )
    assert gw_res.status_code == 201
    rzp_order_id = gw_res.get_json()["payment"]["razorpay_order_id"]
    rzp_payment_id = "pay_mock_999"

    # Bad signature -> 400 and payment_status='failed'
    bad_verify = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/verify",
        json={
            "order_id": order2["order_id"],
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": rzp_payment_id,
            "razorpay_signature": "bad_sig",
        },
    )
    assert bad_verify.status_code == 400

    valid_sig = PaymentService.compute_signature(
        rzp_order_id, rzp_payment_id, cafe_secret
    )
    ok_verify = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/verify",
        json={
            "order_id": order2["order_id"],
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": rzp_payment_id,
            "razorpay_signature": valid_sig,
        },
    )
    assert ok_verify.status_code == 200
    assert ok_verify.get_json()["order"]["payment_status"] == "paid"

    # Customer cancels pending order2
    cust_cancel = client.post(
        f"/customer/cafes/{cafe_id}/orders/{order2['order_id']}/cancel"
    )
    assert cust_cancel.status_code == 200
    assert cust_cancel.get_json()["order"]["status"] == "cancelled"

    # Dashboard & Top items exclude cancelled order2
    dash = client.get("/owner/dashboard", headers=auth_headers(token)).get_json()
    assert dash["orders"]["served"] == 1
    assert dash["orders"]["cancelled"] == 1
    assert dash["revenue"]["total_revenue"] == 462.0

    top = client.get(
        "/owner/analytics/top-items?days=7&limit=5", headers=auth_headers(token)
    ).get_json()
    assert len(top["top_items"]) == 1
    assert top["top_items"][0]["quantity_sold"] == 2
    assert top["top_items"][0]["revenue"] == 500.0

    shift = client.get(
        "/manager/shift-summary", headers=auth_headers(token)
    ).get_json()
    assert shift["today"]["completed_count"] == 1
    assert shift["today"]["cancelled_count"] == 1
    assert shift["out_of_stock"]["addons_count"] == 1


def test_schedule_status_pagination_and_inactive_cafe(client):
    reg = register_cafe_owner(client, cafe_name="Schedule Cafe", email="sched@cafe.test")
    token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    cat = client.post(
        "/admin/categories",
        headers=auth_headers(token),
        json={"name": "Breakfast"},
    ).get_json()["category"]

    # Create a 1-minute window guaranteed to be outside current UTC/local time
    now = datetime.now()
    outside_from = (now + timedelta(hours=2)).strftime("%H:%M")
    outside_to = (now + timedelta(hours=3)).strftime("%H:%M")

    scheduled_item = client.post(
        "/admin/menu-items",
        headers=auth_headers(token),
        json={
            "category_id": cat["category_id"],
            "name": "Morning Pancakes",
            "base_price": 120.0,
            "available_from": outside_from,
            "available_to": outside_to,
        },
    ).get_json()["menu_item"]

    menu = client.get(f"/customer/cafes/{cafe_id}/menu").get_json()
    item_entry = menu["categories"][0]["items"][0]
    assert item_entry["within_schedule"] is False
    assert item_entry["schedule_status"] == "outside_schedule"
    assert item_entry["is_orderable"] is False

    # Ordering an out-of-schedule item fails with 400
    quote_fail = client.post(
        f"/customer/cafes/{cafe_id}/orders/quote",
        json={"items": [{"item_id": scheduled_item["item_id"], "quantity": 1}]},
    )
    assert quote_fail.status_code == 400

    # Pagination on /customer/cafes
    register_cafe_owner(client, cafe_name="Second Cafe", email="second@cafe.test")
    page1 = client.get("/customer/cafes?limit=1&offset=0").get_json()
    page2 = client.get("/customer/cafes?limit=1&offset=1").get_json()
    assert page1["total"] == 2
    assert len(page1["cafes"]) == 1
    assert len(page2["cafes"]) == 1
    assert page1["cafes"][0]["cafe_id"] != page2["cafes"][0]["cafe_id"]

    # Deactivating cafe hides it from customer endpoints & blocks authenticated requests
    patch_cafe = client.patch(
        "/admin/cafe",
        headers=auth_headers(token),
        json={"is_active": False},
    )
    assert patch_cafe.status_code == 200
    assert client.get(f"/customer/cafes/{cafe_id}").status_code == 404
    assert client.get("/admin/cafe", headers=auth_headers(token)).status_code == 403
