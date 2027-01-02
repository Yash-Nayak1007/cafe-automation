import hashlib
import hmac
from decimal import Decimal

from app.extensions import db
from app.models.food_court import FoodCourt
from app.models.user import User
from tests.conftest import auth_headers, register_cafe_owner


def _setup_food_court_scenario(client, app):
    # Create two independent stalls
    s1_reg = register_cafe_owner(
        client,
        cafe_name="Chai Express",
        owner_name="Chai Owner",
        email="chai@fc.test",
        tax_percent=5.0,
        slug="chai-express",
    )
    s2_reg = register_cafe_owner(
        client,
        cafe_name="Noodle Kitchen",
        owner_name="Noodle Owner",
        email="noodle@fc.test",
        tax_percent=12.0,
        slug="noodle-kitchen",
    )

    s1_id = s1_reg["cafe"]["cafe_id"]
    s2_id = s2_reg["cafe"]["cafe_id"]
    s1_token = s1_reg["access_token"]
    s2_token = s2_reg["access_token"]

    # Create kitchen staff for each stall
    client.post(
        "/owner/staff",
        headers=auth_headers(s1_token),
        json={
            "name": "Chai Chef",
            "email": "chaichef@fc.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    client.post(
        "/owner/staff",
        headers=auth_headers(s2_token),
        json={
            "name": "Noodle Chef",
            "email": "noodlechef@fc.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    s1_staff_token = client.post(
        "/auth/login", json={"email": "chaichef@fc.test", "password": "Password@123"}
    ).get_json()["access_token"]
    s2_staff_token = client.post(
        "/auth/login", json={"email": "noodlechef@fc.test", "password": "Password@123"}
    ).get_json()["access_token"]

    # Create menus & discount code on Stall 1
    cat1 = client.post(
        "/owner/categories", headers=auth_headers(s1_token), json={"name": "Tea & Snacks"}
    ).get_json()["category"]["category_id"]
    item1 = client.post(
        "/owner/menu-items",
        headers=auth_headers(s1_token),
        json={"category_id": cat1, "name": "Masala Chai", "base_price": 100.0, "is_veg": True},
    ).get_json()["menu_item"]["item_id"]

    res_disc = client.post(
        "/owner/discounts",
        headers=auth_headers(s1_token),
        json={"code": "CHAI10", "type": "percent", "value": 10.0, "is_active": True},
    )
    assert res_disc.status_code == 201, res_disc.get_json()

    cat2 = client.post(
        "/owner/categories", headers=auth_headers(s2_token), json={"name": "Wok Bowls"}
    ).get_json()["category"]["category_id"]
    item2 = client.post(
        "/owner/menu-items",
        headers=auth_headers(s2_token),
        json={"category_id": cat2, "name": "Hakka Noodles", "base_price": 200.0, "is_veg": True},
    ).get_json()["menu_item"]["item_id"]

    # Create Food Court and food_court_manager directly in DB
    with app.app_context():
        fc = FoodCourt(
            name="Central Food Court",
            slug="central-food-court",
            address="Level 2, City Mall",
            is_active=True,
        )
        db.session.add(fc)
        db.session.flush()

        fc_mgr = User(
            cafe_id=None,
            food_court_id=fc.food_court_id,
            name="Court Manager",
            email="fcmgr@fc.test",
            role="food_court_manager",
            is_active=True,
        )
        fc_mgr.set_password("Password@123")
        db.session.add(fc_mgr)
        db.session.commit()
        fc_id = fc.food_court_id

    fc_mgr_token = client.post(
        "/auth/login", json={"email": "fcmgr@fc.test", "password": "Password@123"}
    ).get_json()["access_token"]

    # Assign both stalls via Food Court Manager endpoint
    assert (
        client.post(
            "/foodcourt/manage/stalls",
            headers=auth_headers(fc_mgr_token),
            json={"cafe_id": s1_id, "cuisine": "Beverages"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/foodcourt/manage/stalls",
            headers=auth_headers(fc_mgr_token),
            json={"cafe_id": s2_id, "cuisine": "Asian"},
        ).status_code
        == 201
    )

    return {
        "fc_id": fc_id,
        "fc_mgr_token": fc_mgr_token,
        "s1_id": s1_id,
        "s2_id": s2_id,
        "s1_token": s1_token,
        "s2_token": s2_token,
        "s1_staff_token": s1_staff_token,
        "s2_staff_token": s2_staff_token,
        "item1": item1,
        "item2": item2,
    }


def test_food_court_quote_split_payment_kitchen_isolation_and_partial_cancel(client, app):
    ctx = _setup_food_court_scenario(client, app)
    fc_id = ctx["fc_id"]

    # Public food court details & combined menu
    fc_res = client.get(f"/foodcourt/{fc_id}?table=5")
    assert fc_res.status_code == 200
    assert len(fc_res.get_json()["food_court"]["stalls"]) == 2

    menu_res = client.get(f"/foodcourt/{fc_id}/menu")
    assert menu_res.status_code == 200
    assert len(menu_res.get_json()["stalls"]) == 2

    # Quote across 2 stalls (Stall 1: 2*100=200 - 10% (20) = 180 + 5% tax (9) = 189)
    # (Stall 2: 1*200=200 + 12% tax (24) = 224) => Combined total = 413.0
    quote_payload = {
        "stalls": [
            {
                "cafe_id": ctx["s1_id"],
                "discount_code": "CHAI10",
                "items": [{"item_id": ctx["item1"], "quantity": 2}],
            },
            {
                "cafe_id": ctx["s2_id"],
                "items": [{"item_id": ctx["item2"], "quantity": 1}],
            },
        ]
    }
    q_res = client.post(f"/foodcourt/{fc_id}/orders/quote", json=quote_payload)
    assert q_res.status_code == 200, q_res.get_json()
    q = q_res.get_json()["quote"]
    assert q["subtotal"] == 400.0
    assert q["discount_amount"] == 20.0
    assert q["tax"] == 33.0
    assert q["total"] == 413.0

    # Configure separate per-stall Razorpay gateways for Stall 1 and Stall 2
    s1_secret = "stall1_secret_fc_001"
    s2_secret = "stall2_secret_fc_002"
    for tok, kid, ksec in (
        (ctx["s1_token"], "rzp_test_stall1fc001", s1_secret),
        (ctx["s2_token"], "rzp_test_stall2fc002", s2_secret),
    ):
        assert (
            client.put(
                "/owner/payment-gateway",
                headers=auth_headers(tok),
                json={"key_id": kid, "key_secret": ksec, "is_enabled": True},
            ).status_code
            == 200
        )
        assert (
            client.post("/owner/payment-gateway/test", headers=auth_headers(tok)).status_code
            == 200
        )

    # Place multi-stall order for table 5 -> split into 2 linked sub-orders
    order_res = client.post(
        f"/foodcourt/{fc_id}/orders",
        json={
            **quote_payload,
            "table_no": "5",
            "customer_name": "Riya",
            "customer_phone": "9876543210",
            "payment_method": "razorpay",
        },
    )
    assert order_res.status_code == 201, order_res.get_json()
    fc_order = order_res.get_json()["food_court_order"]
    fc_order_id = fc_order["fc_order_id"]
    assert fc_order["table_no"] == "5"
    assert fc_order["total"] == 413.0
    assert fc_order["status"] == "pending"
    assert len(fc_order["sub_orders"]) == 2
    sub_by_cafe = {s["cafe_id"]: s for s in fc_order["sub_orders"]}
    s1_order_id = sub_by_cafe[ctx["s1_id"]]["order_id"]
    s2_order_id = sub_by_cafe[ctx["s2_id"]]["order_id"]

    # Combined food court Razorpay endpoint is removed (per-stall payments only)
    assert (
        client.post(
            f"/foodcourt/{fc_id}/payments/razorpay/order",
            json={"fc_order_id": fc_order_id},
        ).status_code
        == 404
    )

    # Unpaid online stall orders stay hidden from kitchen queues and cannot move to preparing
    assert (
        client.get("/manager/orders/queue", headers=auth_headers(ctx["s1_staff_token"])).get_json()[
            "orders"
        ]
        == []
    )
    assert (
        client.patch(
            f"/manager/orders/{s1_order_id}/status",
            headers=auth_headers(ctx["s1_staff_token"]),
            json={"status": "preparing"},
        ).status_code
        == 409
    )

    # Pay Stall 1 directly to Stall 1's Razorpay account; Stall 2 remains unpaid and out of kitchen queue
    p1 = client.post(
        f"/customer/cafes/{ctx['s1_id']}/payments/razorpay/order",
        json={"order_id": s1_order_id},
    )
    assert p1.status_code == 201, p1.get_json()
    p1_data = p1.get_json()["payment"]
    assert p1_data["razorpay_key_id"] == "rzp_test_stall1fc001"
    sig1 = hmac.new(
        s1_secret.encode("utf-8"),
        f"{p1_data['razorpay_order_id']}|pay_mock_s1_001".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    v1 = client.post(
        f"/customer/cafes/{ctx['s1_id']}/payments/razorpay/verify",
        json={
            "order_id": s1_order_id,
            "razorpay_order_id": p1_data["razorpay_order_id"],
            "razorpay_payment_id": "pay_mock_s1_001",
            "razorpay_signature": sig1,
        },
    )
    assert v1.status_code == 200, v1.get_json()
    assert v1.get_json()["order"]["payment_status"] == "paid"

    q1_mid = client.get("/manager/orders/queue", headers=auth_headers(ctx["s1_staff_token"])).get_json()["orders"]
    q2_mid = client.get("/manager/orders/queue", headers=auth_headers(ctx["s2_staff_token"])).get_json()["orders"]
    assert [o["order_id"] for o in q1_mid] == [s1_order_id]
    assert q2_mid == []

    # Pay Stall 2 directly to Stall 2's Razorpay account -> parent fc_order becomes paid too
    p2 = client.post(
        f"/customer/cafes/{ctx['s2_id']}/payments/razorpay/order",
        json={"order_id": s2_order_id},
    )
    assert p2.status_code == 201, p2.get_json()
    p2_data = p2.get_json()["payment"]
    assert p2_data["razorpay_key_id"] == "rzp_test_stall2fc002"
    sig2 = hmac.new(
        s2_secret.encode("utf-8"),
        f"{p2_data['razorpay_order_id']}|pay_mock_s2_001".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    v2 = client.post(
        f"/customer/cafes/{ctx['s2_id']}/payments/razorpay/verify",
        json={
            "order_id": s2_order_id,
            "razorpay_order_id": p2_data["razorpay_order_id"],
            "razorpay_payment_id": "pay_mock_s2_001",
            "razorpay_signature": sig2,
        },
    )
    assert v2.status_code == 200, v2.get_json()

    fc_track = client.get(f"/foodcourt/{fc_id}/orders/{fc_order_id}")
    assert fc_track.status_code == 200
    verified_fc = fc_track.get_json()["food_court_order"]
    assert verified_fc["payment_status"] == "paid"
    assert all(s["payment_status"] == "paid" for s in verified_fc["sub_orders"])

    # Kitchen isolation: Stall 1 staff sees ONLY s1_order_id; Stall 2 staff sees ONLY s2_order_id
    q1 = client.get("/manager/orders/queue", headers=auth_headers(ctx["s1_staff_token"])).get_json()[
        "orders"
    ]
    q2 = client.get("/manager/orders/queue", headers=auth_headers(ctx["s2_staff_token"])).get_json()[
        "orders"
    ]
    assert [o["order_id"] for o in q1] == [s1_order_id]
    assert [o["order_id"] for o in q2] == [s2_order_id]

    # Food Court Manager sees ALL stalls' orders in one view
    fc_orders_all = client.get(
        "/foodcourt/manage/orders", headers=auth_headers(ctx["fc_mgr_token"])
    ).get_json()["orders"]
    assert {o["order_id"] for o in fc_orders_all} == {s1_order_id, s2_order_id}

    # Stall 1 kitchen moves order to preparing -> parent status updates to preparing
    res_prep = client.patch(
        f"/manager/orders/{s1_order_id}/status",
        headers=auth_headers(ctx["s1_staff_token"]),
        json={"status": "preparing"},
    )
    assert res_prep.status_code == 200
    tracked = client.get(f"/foodcourt/{fc_id}/orders/{fc_order_id}").get_json()["food_court_order"]
    assert tracked["status"] == "preparing"

    # Cannot cancel Stall 1 order now that it is preparing (409)
    res_cancel_prep = client.post(
        f"/foodcourt/{fc_id}/orders/{fc_order_id}/stalls/{s1_order_id}/cancel"
    )
    assert res_cancel_prep.status_code == 409

    # Stall 2 is still pending -> partial per-stall cancel succeeds & adjusts parent totals
    res_cancel_s2 = client.post(
        f"/foodcourt/{fc_id}/orders/{fc_order_id}/stalls/{s2_order_id}/cancel"
    )
    assert res_cancel_s2.status_code == 200, res_cancel_s2.get_json()
    after_cancel = res_cancel_s2.get_json()["food_court_order"]
    assert Decimal(str(after_cancel["total"])) == Decimal("189.0")
    sub_map_after = {s["order_id"]: s for s in after_cancel["sub_orders"]}
    assert sub_map_after[s2_order_id]["status"] == "cancelled"
    assert sub_map_after[s1_order_id]["status"] == "preparing"

    # Mark Stall 1 ready then served -> parent derives ready then served
    assert (
        client.patch(
            f"/manager/orders/{s1_order_id}/status",
            headers=auth_headers(ctx["s1_staff_token"]),
            json={"status": "ready"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/manager/orders/{s1_order_id}/status",
            headers=auth_headers(ctx["s1_staff_token"]),
            json={"status": "served"},
        ).status_code
        == 200
    )
    final_tracked = client.get(f"/foodcourt/{fc_id}/orders/{fc_order_id}").get_json()[
        "food_court_order"
    ]
    assert final_tracked["status"] == "served"


def test_food_court_role_restrictions_reports_and_qr_tables(client, app):
    ctx = _setup_food_court_scenario(client, app)

    # Regular cafe owner cannot access /foodcourt/manage/*
    assert (
        client.get("/foodcourt/manage/orders", headers=auth_headers(ctx["s1_token"])).status_code
        == 403
    )

    # Food court manager cannot access /owner/* or /superadmin/*
    assert (
        client.get("/owner/orders", headers=auth_headers(ctx["fc_mgr_token"])).status_code == 403
    )
    assert (
        client.get("/superadmin/cafes", headers=auth_headers(ctx["fc_mgr_token"])).status_code == 403
    )

    # Closed stall rejects food court quote cleanly
    client.patch(
        f"/foodcourt/manage/stalls/{ctx['s2_id']}",
        headers=auth_headers(ctx["fc_mgr_token"]),
        json={"is_open": False},
    )
    closed_quote = client.post(
        f"/foodcourt/{ctx['fc_id']}/orders/quote",
        json={
            "stalls": [
                {"cafe_id": ctx["s2_id"], "items": [{"item_id": ctx["item2"], "quantity": 1}]}
            ]
        },
    )
    assert closed_quote.status_code == 400

    # Food court manager generates table QRs and exports CSV reports
    t_bulk = client.post(
        "/foodcourt/manage/tables/bulk",
        headers=auth_headers(ctx["fc_mgr_token"]),
        json={"start_no": 1, "end_no": 3},
    )
    assert t_bulk.status_code == 201
    assert t_bulk.get_json()["tables"][0]["qr_url"] == (
        f"http://localhost:5173/fc/{ctx['fc_id']}?table=1"
    )

    rep_res = client.get("/foodcourt/manage/reports", headers=auth_headers(ctx["fc_mgr_token"]))
    assert rep_res.status_code == 200
    assert len(rep_res.get_json()["report"]["stalls"]) == 2

    csv_res = client.get(
        "/foodcourt/manage/reports/export", headers=auth_headers(ctx["fc_mgr_token"])
    )
    assert csv_res.status_code == 200
    assert b"Stall Name" in csv_res.data

