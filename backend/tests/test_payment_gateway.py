from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from types import SimpleNamespace

from app.extensions import db
from app.models.cafe import Cafe
from app.models.order import Order
from app.models.payment_gateway import CafePaymentGateway
from app.models.platform import Invoice, Plan, Subscription
from app.models.user import User
from app.services.payment_service import PaymentService
from app.services.subscription_service import run_daily_subscription_billing
from tests.conftest import auth_headers, register_cafe_owner


def _create_super_admin_token(app, client, email="billing_root@platform.test"):
    with app.app_context():
        admin = User.query.filter_by(email=email).first()
        if not admin:
            admin = User(
                cafe_id=None,
                food_court_id=None,
                name="Platform Admin",
                email=email,
                role="admin",
                platform_role="super_admin",
                is_active=True,
            )
            admin.set_password("Admin@123")
            db.session.add(admin)
            db.session.commit()
    res = client.post("/superadmin/login", json={"email": email, "password": "Admin@123"})
    assert res.status_code == 200, res.get_json()
    return res.get_json()["access_token"]


def _setup_cafe_with_item(
    client,
    *,
    cafe_name: str,
    email: str,
    item_name: str = "Signature Latte",
    price: float = 200.0,
):
    reg = register_cafe_owner(client, cafe_name=cafe_name, email=email, tax_percent=5.0)
    token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    cat_res = client.post(
        "/owner/categories",
        headers=auth_headers(token),
        json={"name": "Menu"},
    )
    assert cat_res.status_code == 201
    cat_id = cat_res.get_json()["category"]["category_id"]

    item_res = client.post(
        "/owner/menu-items",
        headers=auth_headers(token),
        json={"category_id": cat_id, "name": item_name, "base_price": price},
    )
    assert item_res.status_code == 201
    item_id = item_res.get_json()["menu_item"]["item_id"]
    return token, cafe_id, item_id


def _configure_and_verify_gateway(
    client,
    owner_token: str,
    *,
    key_id: str,
    key_secret: str,
    webhook_secret: str | None = None,
):
    payload = {
        "key_id": key_id,
        "key_secret": key_secret,
        "is_enabled": True,
    }
    if webhook_secret is not None:
        payload["webhook_secret"] = webhook_secret
    save_res = client.put(
        "/owner/payment-gateway",
        headers=auth_headers(owner_token),
        json=payload,
    )
    assert save_res.status_code == 200, save_res.get_json()
    gw = save_res.get_json()["gateway"]
    assert gw["key_id_masked"].endswith(key_id[-4:])
    assert "key_secret" not in gw
    assert "key_secret_encrypted" not in gw
    assert "webhook_secret" not in gw
    assert gw["is_verified"] is False

    test_res = client.post(
        "/owner/payment-gateway/test",
        headers=auth_headers(owner_token),
    )
    assert test_res.status_code == 200, test_res.get_json()
    assert test_res.get_json()["gateway"]["is_verified"] is True
    return test_res.get_json()["gateway"]


def test_legacy_global_endpoints_removed_and_unconfigured_cafe_blocked(client, app):
    # Global /api/create-order, /api/verify-payment, and global webhook without cafe_id are gone
    assert client.post("/api/create-order", json={"amount": 100}).status_code == 404
    assert client.post("/api/verify-payment", json={}).status_code == 404
    assert client.post("/customer/payments/razorpay/webhook", json={}).status_code == 404

    # Even with platform .env Razorpay credentials configured, unconfigured cafes NEVER fall back
    app.config["RAZORPAY_KEY_ID"] = "rzp_test_platform_fallback_forbidden"
    app.config["RAZORPAY_KEY_SECRET"] = "platform_secret_forbidden"
    app.config["RAZORPAY_MOCK_MODE"] = True

    cust_global = client.get("/customer/payments/razorpay/status")
    assert cust_global.status_code == 200
    assert cust_global.get_json()["gateway"]["configured"] is False
    assert cust_global.get_json()["gateway"]["per_cafe_required"] is True

    fc_global = client.get("/foodcourt/payments/razorpay/status")
    assert fc_global.status_code == 200
    assert fc_global.get_json()["gateway"]["configured"] is False
    assert fc_global.get_json()["gateway"]["per_stall_required"] is True

    owner_token, cafe_id, item_id = _setup_cafe_with_item(
        client, cafe_name="Cash Only Cafe", email="cash@cafe.test", price=120.0
    )

    status_res = client.get(f"/customer/cafes/{cafe_id}/payments/razorpay/status")
    assert status_res.status_code == 200
    assert status_res.get_json()["gateway"]["configured"] is False

    menu_res = client.get(f"/customer/cafes/{cafe_id}/menu")
    assert menu_res.status_code == 200
    assert menu_res.get_json()["cafe"]["online_payment_available"] is False

    # Customer cannot place online order at unconfigured cafe
    online_try = client.post(
        f"/customer/cafes/{cafe_id}/orders",
        json={
            "customer_name": "Ravi",
            "payment_mode": "online",
            "payment_method": "razorpay",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    )
    assert online_try.status_code == 400

    # Pay at counter works, and later attempting to create a Razorpay order still fails
    counter_ord = client.post(
        f"/customer/cafes/{cafe_id}/orders",
        json={
            "customer_name": "Ravi",
            "payment_mode": "counter",
            "payment_method": "counter",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    )
    assert counter_ord.status_code == 201
    order_id = counter_ord.get_json()["order"]["order_id"]

    rzp_try = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/order",
        json={"order_id": order_id},
    )
    assert rzp_try.status_code == 400

    # Saving keys without verifying keeps configured=False until /test succeeds
    assert (
        client.put(
            "/owner/payment-gateway",
            headers=auth_headers(owner_token),
            json={
                "key_id": "rzp_test_unverified123",
                "key_secret": "unverified_secret_123",
                "is_enabled": True,
            },
        ).status_code
        == 200
    )
    assert (
        client.get(f"/customer/cafes/{cafe_id}/payments/razorpay/status").get_json()["gateway"][
            "configured"
        ]
        is False
    )

    # Disabling gateway blocks online payments even after verification
    assert (
        client.post("/owner/payment-gateway/test", headers=auth_headers(owner_token)).status_code
        == 200
    )
    assert (
        client.get(f"/customer/cafes/{cafe_id}/payments/razorpay/status").get_json()["gateway"][
            "configured"
        ]
        is True
    )
    dis_res = client.post("/owner/payment-gateway/disable", headers=auth_headers(owner_token))
    assert dis_res.status_code == 200
    assert dis_res.get_json()["gateway"]["is_enabled"] is False
    assert (
        client.get(f"/customer/cafes/{cafe_id}/payments/razorpay/status").get_json()["gateway"][
            "configured"
        ]
        is False
    )


def test_owner_gateway_encryption_test_against_razorpay_and_isolation(client, app, monkeypatch):
    owner_a, cafe_a, _ = _setup_cafe_with_item(
        client, cafe_name="Gateway Cafe A", email="gwa@cafe.test"
    )
    owner_b, _cafe_b, _ = _setup_cafe_with_item(
        client, cafe_name="Gateway Cafe B", email="gwb@cafe.test"
    )

    # Staff cannot view or mutate owner payment gateway
    staff_reg = client.post(
        "/owner/staff",
        headers=auth_headers(owner_a),
        json={
            "name": "Cashier",
            "email": "cashiera@cafe.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert staff_reg.status_code == 201
    staff_login = client.post(
        "/auth/login", json={"email": "cashiera@cafe.test", "password": "Password@123"}
    )
    staff_tok = staff_login.get_json()["access_token"]
    assert client.get("/owner/payment-gateway", headers=auth_headers(staff_tok)).status_code == 403
    assert client.put("/owner/payment-gateway", headers=auth_headers(staff_tok), json={}).status_code == 403

    app.config["RAZORPAY_MOCK_MODE"] = False
    save_res = client.put(
        "/owner/payment-gateway",
        headers=auth_headers(owner_a),
        json={
            "key_id": "rzp_live_cafeA_9999",
            "key_secret": "cafeA_live_secret_plain",
            "webhook_secret": "cafeA_wh_secret_plain",
            "is_enabled": True,
        },
    )
    assert save_res.status_code == 200
    assert save_res.get_json()["gateway"]["environment"] == "live"
    assert save_res.get_json()["gateway"]["webhook_url"].endswith(
        f"/api/customer/payments/razorpay/webhook/{cafe_a}"
    )

    # Secrets must be encrypted in the DB (never plaintext)
    with app.app_context():
        rec = CafePaymentGateway.query.filter_by(cafe_id=cafe_a).first()
        assert rec is not None
        assert rec.key_secret_encrypted != "cafeA_live_secret_plain"
        assert "cafeA_live_secret_plain" not in rec.key_secret_encrypted
        assert rec.webhook_secret_encrypted != "cafeA_wh_secret_plain"
        assert "cafeA_wh_secret_plain" not in rec.webhook_secret_encrypted

    # Live /test failing 401 against Razorpay leaves gateway unverified
    def fake_get_401(url, auth=None, timeout=15):
        assert url == "https://api.razorpay.com/v1/orders?count=1"
        assert auth == ("rzp_live_cafeA_9999", "cafeA_live_secret_plain")
        return SimpleNamespace(status_code=401, json=lambda: {"error": {"description": "Auth failed"}})

    monkeypatch.setattr("app.services.payment_service.requests.get", fake_get_401)
    bad_test = client.post("/owner/payment-gateway/test", headers=auth_headers(owner_a))
    assert bad_test.status_code == 400
    assert (
        client.get("/owner/payment-gateway", headers=auth_headers(owner_a)).get_json()["gateway"][
            "is_verified"
        ]
        is False
    )

    # Live /test returning 200 marks gateway verified; owner B still sees empty gateway
    def fake_get_200(url, auth=None, timeout=15):
        assert auth == ("rzp_live_cafeA_9999", "cafeA_live_secret_plain")
        return SimpleNamespace(status_code=200, json=lambda: {"items": []})

    monkeypatch.setattr("app.services.payment_service.requests.get", fake_get_200)
    ok_test = client.post("/owner/payment-gateway/test", headers=auth_headers(owner_a))
    assert ok_test.status_code == 200
    assert ok_test.get_json()["gateway"]["is_verified"] is True

    gw_b = client.get("/owner/payment-gateway", headers=auth_headers(owner_b)).get_json()["gateway"]
    assert gw_b["configured"] is False
    assert gw_b["key_id_masked"] is None


def test_per_cafe_keys_wrong_cafe_signature_and_webhook_isolation(client, app, monkeypatch):
    # Platform keys are distinct and must never be used for cafe orders
    platform_key = "rzp_test_platform_only"
    platform_secret = "platform_secret_only"
    platform_wh = "platform_wh_only"
    app.config["RAZORPAY_KEY_ID"] = platform_key
    app.config["RAZORPAY_KEY_SECRET"] = platform_secret
    app.config["RAZORPAY_WEBHOOK_SECRET"] = platform_wh
    app.config["RAZORPAY_MOCK_MODE"] = False

    owner_a, cafe_a, item_a = _setup_cafe_with_item(
        client, cafe_name="Cafe Alpha", email="alpha@cafe.test", price=200.0
    )
    owner_b, cafe_b, item_b = _setup_cafe_with_item(
        client, cafe_name="Cafe Beta", email="beta@cafe.test", price=300.0
    )

    secret_a = "alpha_secret_111"
    wh_a = "alpha_wh_111"
    secret_b = "beta_secret_222"
    wh_b = "beta_wh_222"

    monkeypatch.setattr(
        "app.services.payment_service.requests.get",
        lambda *args, **kwargs: SimpleNamespace(status_code=200, json=lambda: {"items": []}),
    )
    _configure_and_verify_gateway(
        client, owner_a, key_id="rzp_test_alpha111", key_secret=secret_a, webhook_secret=wh_a
    )
    _configure_and_verify_gateway(
        client, owner_b, key_id="rzp_test_beta222", key_secret=secret_b, webhook_secret=wh_b
    )

    # Place one online order in Cafe A (total 210) and one in Cafe B (total 315)
    ord_a = client.post(
        f"/customer/cafes/{cafe_a}/orders",
        json={"customer_name": "Alice", "payment_mode": "online", "items": [{"item_id": item_a, "quantity": 1}]},
    ).get_json()["order"]
    ord_b = client.post(
        f"/customer/cafes/{cafe_b}/orders",
        json={"customer_name": "Bob", "payment_mode": "online", "items": [{"item_id": item_b, "quantity": 1}]},
    ).get_json()["order"]

    seen_auth = []

    def fake_post(url, auth=None, json=None, timeout=15):
        seen_auth.append((url, auth, json))
        rzp_id = f"order_rzp_{len(seen_auth)}"
        return SimpleNamespace(
            status_code=200,
            json=lambda rzp_id=rzp_id, json=json: {
                "id": rzp_id,
                "amount": json["amount"],
                "currency": "INR",
                "receipt": json["receipt"],
            },
        )

    monkeypatch.setattr("app.services.payment_service.requests.post", fake_post)

    # Cafe A's order must authenticate to Razorpay with Cafe A's keys
    gw_a = client.post(
        f"/customer/cafes/{cafe_a}/payments/razorpay/order",
        json={"order_id": ord_a["order_id"]},
    )
    assert gw_a.status_code == 201
    pay_a = gw_a.get_json()["payment"]
    assert pay_a["razorpay_key_id"] == "rzp_test_alpha111"
    assert pay_a["amount"] == 21000
    assert seen_auth[0][1] == ("rzp_test_alpha111", secret_a)

    # Cafe B's order must authenticate with Cafe B's keys
    gw_b = client.post(
        f"/customer/cafes/{cafe_b}/payments/razorpay/order",
        json={"order_id": ord_b["order_id"]},
    )
    assert gw_b.status_code == 201
    pay_b = gw_b.get_json()["payment"]
    assert pay_b["razorpay_key_id"] == "rzp_test_beta222"
    assert pay_b["amount"] == 31500
    assert seen_auth[1][1] == ("rzp_test_beta222", secret_b)

    # Cross-cafe route order lookup rejected (404)
    assert (
        client.post(
            f"/customer/cafes/{cafe_b}/payments/razorpay/order",
            json={"order_id": ord_a["order_id"]},
        ).status_code
        == 404
    )

    # Signing Cafe A's order with Cafe B's secret or platform secret must fail (400)
    bad_sig_b = PaymentService.compute_signature(pay_a["razorpay_order_id"], "pay_a_1", secret_b)
    bad_sig_platform = PaymentService.compute_signature(pay_a["razorpay_order_id"], "pay_a_1", platform_secret)
    for bad_sig in (bad_sig_b, bad_sig_platform):
        res_bad = client.post(
            f"/customer/cafes/{cafe_a}/payments/razorpay/verify",
            json={
                "order_id": ord_a["order_id"],
                "razorpay_order_id": pay_a["razorpay_order_id"],
                "razorpay_payment_id": "pay_a_1",
                "razorpay_signature": bad_sig,
            },
        )
        assert res_bad.status_code == 400

    # Cross-cafe webhook checks:
    payload_b = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_wh_b_1",
                    "order_id": pay_b["razorpay_order_id"],
                    "notes": {"order_id": str(ord_b["order_id"]), "cafe_id": str(cafe_b)},
                }
            }
        },
    }
    raw_b = __import__("json").dumps(payload_b).encode("utf-8")

    # 1) Wrong secret on Cafe A's webhook URL -> 400
    sig_wrong_wh = hmac.new(wh_b.encode("utf-8"), raw_b, hashlib.sha256).hexdigest()
    assert (
        client.post(
            f"/api/customer/payments/razorpay/webhook/{cafe_a}",
            data=raw_b,
            content_type="application/json",
            headers={"X-Razorpay-Signature": sig_wrong_wh},
        ).status_code
        == 400
    )

    # 2) Valid Cafe A webhook secret targeting Cafe B's order -> does NOT touch Cafe B!
    sig_a_for_b = hmac.new(wh_a.encode("utf-8"), raw_b, hashlib.sha256).hexdigest()
    cross_wh = client.post(
        f"/api/customer/payments/razorpay/webhook/{cafe_a}",
        data=raw_b,
        content_type="application/json",
        headers={"X-Razorpay-Signature": sig_a_for_b},
    )
    assert cross_wh.status_code == 200
    assert cross_wh.get_json()["processed"] is False
    assert (
        client.get(f"/customer/cafes/{cafe_b}/orders/{ord_b['order_id']}").get_json()["order"][
            "payment_status"
        ]
        == "pending"
    )

    # 3) Valid Cafe A webhook marks ONLY Cafe A order paid, and duplicate is idempotent
    payload_a = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_wh_a_1",
                    "order_id": pay_a["razorpay_order_id"],
                    "notes": {"order_id": str(ord_a["order_id"]), "cafe_id": str(cafe_a)},
                }
            }
        },
    }
    raw_a = __import__("json").dumps(payload_a).encode("utf-8")
    sig_a = hmac.new(wh_a.encode("utf-8"), raw_a, hashlib.sha256).hexdigest()
    ok_wh = client.post(
        f"/api/customer/payments/razorpay/webhook/{cafe_a}",
        data=raw_a,
        content_type="application/json",
        headers={"X-Razorpay-Signature": sig_a},
    )
    assert ok_wh.status_code == 200
    assert ok_wh.get_json()["processed"] is True
    assert (
        client.get(f"/customer/cafes/{cafe_a}/orders/{ord_a['order_id']}").get_json()["order"][
            "payment_status"
        ]
        == "paid"
    )
    dup_wh = client.post(
        f"/api/customer/payments/razorpay/webhook/{cafe_a}",
        data=raw_a,
        content_type="application/json",
        headers={"X-Razorpay-Signature": sig_a},
    )
    assert dup_wh.status_code == 200
    assert dup_wh.get_json()["already_processed"] is True

    # 4) Signing Cafe B with Cafe B's secret works via /verify, then webhook refund marks refunded
    sig_b_ok = PaymentService.compute_signature(pay_b["razorpay_order_id"], "pay_b_ok", secret_b)
    ver_b = client.post(
        f"/customer/cafes/{cafe_b}/payments/razorpay/verify",
        json={
            "order_id": ord_b["order_id"],
            "razorpay_order_id": pay_b["razorpay_order_id"],
            "razorpay_payment_id": "pay_b_ok",
            "razorpay_signature": sig_b_ok,
        },
    )
    assert ver_b.status_code == 200
    assert ver_b.get_json()["order"]["payment_status"] == "paid"

    refund_payload = {
        "event": "payment.refunded",
        "payload": {
            "payment": {"entity": {"id": "pay_b_ok", "order_id": pay_b["razorpay_order_id"]}},
            "refund": {"entity": {"payment_id": "pay_b_ok"}},
        },
    }
    raw_ref = __import__("json").dumps(refund_payload).encode("utf-8")
    sig_ref = hmac.new(wh_b.encode("utf-8"), raw_ref, hashlib.sha256).hexdigest()
    ref_wh = client.post(
        f"/api/customer/payments/razorpay/webhook/{cafe_b}",
        data=raw_ref,
        content_type="application/json",
        headers={"X-Razorpay-Signature": sig_ref},
    )
    assert ref_wh.status_code == 200
    assert (
        client.get(f"/customer/cafes/{cafe_b}/orders/{ord_b['order_id']}").get_json()["order"][
            "payment_status"
        ]
        == "refunded"
    )


def test_unpaid_online_order_kitchen_hold_and_switch_to_counter(client, app):
    owner_tok, cafe_id, item_id = _setup_cafe_with_item(
        client, cafe_name="Hold Kitchen Cafe", email="hold@cafe.test", price=200.0
    )
    _configure_and_verify_gateway(
        client, owner_tok, key_id="rzp_test_hold123", key_secret="hold_secret_123"
    )
    # Configure 10% online incentive capped at 25
    assert (
        client.patch(
            "/owner/cafe",
            headers=auth_headers(owner_tok),
            json={
                "online_incentive_type": "percent",
                "online_incentive_value": 10.0,
                "online_incentive_cap": 25.0,
            },
        ).status_code
        == 200
    )

    # Order 200 -> 10% capped at 20 discount = 180; 5% tax = 9 -> 189 online total
    ord_res = client.post(
        f"/customer/cafes/{cafe_id}/orders",
        json={
            "customer_name": "Kiran",
            "payment_mode": "online",
            "payment_method": "razorpay",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    )
    assert ord_res.status_code == 201
    order = ord_res.get_json()["order"]
    order_id = order["order_id"]
    assert order["online_discount_amount"] == 20.0
    assert order["total"] == 189.0
    assert order["payment_status"] == "pending"

    # Unpaid online order must NOT appear in kitchen queue and cannot move to preparing
    q_res = client.get("/manager/orders/queue", headers=auth_headers(owner_tok))
    assert q_res.status_code == 200
    assert q_res.get_json()["orders"] == []
    assert (
        client.patch(
            f"/manager/orders/{order_id}/status",
            headers=auth_headers(owner_tok),
            json={"status": "preparing"},
        ).status_code
        == 409
    )

    # Customer chooses Pay at Counter instead -> strips online discount & recalculates total (200 + 10 tax = 210)
    sw_res = client.post(f"/customer/cafes/{cafe_id}/orders/{order_id}/switch-to-counter")
    assert sw_res.status_code == 200, sw_res.get_json()
    switched = sw_res.get_json()["order"]
    assert switched["payment_mode"] == "counter"
    assert switched["payment_method"] == "counter"
    assert switched["online_discount_amount"] == 0.0
    assert switched["total"] == 210.0

    # Now order enters kitchen queue and can move to preparing
    q_after = client.get("/manager/orders/queue", headers=auth_headers(owner_tok))
    assert [o["order_id"] for o in q_after.get_json()["orders"]] == [order_id]
    assert (
        client.patch(
            f"/manager/orders/{order_id}/status",
            headers=auth_headers(owner_tok),
            json={"status": "preparing"},
        ).status_code
        == 200
    )


def test_food_court_partial_payment_unconfigured_stall_and_switch_to_counter(client, app):
    super_tok = _create_super_admin_token(app, client, email="fc_split@platform.test")
    fc_id = client.post(
        "/superadmin/food-courts",
        headers=auth_headers(super_tok),
        json={"name": "Split Mall FC"},
    ).get_json()["food_court"]["food_court_id"]

    t1, s1_id, item1_id = _setup_cafe_with_item(
        client, cafe_name="Configured Stall", email="cs1@fc.test", price=200.0
    )
    t2, s2_id, item2_id = _setup_cafe_with_item(
        client, cafe_name="Counter Only Stall", email="cs2@fc.test", price=100.0
    )
    for tok, sid in ((t1, s1_id), (t2, s2_id)):
        assert (
            client.post(
                f"/superadmin/food-courts/{fc_id}/stalls",
                headers=auth_headers(super_tok),
                json={"cafe_id": sid, "token_prefix": "M"},
            ).status_code
            == 201
        )

    _configure_and_verify_gateway(
        client, t1, key_id="rzp_test_st1_only", key_secret="st1_secret_only"
    )
    # Note: Stall 2 does NOT have a Razorpay gateway yet!

    # Asking for Stall 2 online fails with 400
    bad_fc = client.post(
        f"/foodcourt/{fc_id}/orders",
        json={
            "customer_name": "Meera",
            "stalls": [
                {"cafe_id": s1_id, "payment_mode": "online", "items": [{"item_id": item1_id, "quantity": 1}]},
                {"cafe_id": s2_id, "payment_mode": "online", "items": [{"item_id": item2_id, "quantity": 1}]},
            ],
        },
    )
    assert bad_fc.status_code == 400

    # Mixed checkout: Stall 1 online + Stall 2 counter succeeds!
    mixed_fc = client.post(
        f"/foodcourt/{fc_id}/orders",
        json={
            "customer_name": "Meera",
            "stalls": [
                {"cafe_id": s1_id, "payment_mode": "online", "items": [{"item_id": item1_id, "quantity": 1}]},
                {"cafe_id": s2_id, "payment_mode": "counter", "items": [{"item_id": item2_id, "quantity": 1}]},
            ],
        },
    )
    assert mixed_fc.status_code == 201, mixed_fc.get_json()
    fc_order = mixed_fc.get_json()["food_court_order"]
    sub_by_cafe = {s["cafe_id"]: s for s in fc_order["sub_orders"]}
    assert sub_by_cafe[s1_id]["payment_mode"] == "online"
    assert sub_by_cafe[s2_id]["payment_mode"] == "counter"

    # Now configure Stall 2, place a both-online FC order, pay Stall 1, and switch Stall 2 to Counter
    _configure_and_verify_gateway(
        client, t2, key_id="rzp_test_st2_now", key_secret="st2_secret_now"
    )
    both_online = client.post(
        f"/foodcourt/{fc_id}/orders",
        json={
            "customer_name": "Arjun",
            "payment_method": "razorpay",
            "stalls": [
                {"cafe_id": s1_id, "items": [{"item_id": item1_id, "quantity": 1}]},
                {"cafe_id": s2_id, "items": [{"item_id": item2_id, "quantity": 1}]},
            ],
        },
    ).get_json()["food_court_order"]
    subs = {s["cafe_id"]: s for s in both_online["sub_orders"]}
    o1_id = subs[s1_id]["order_id"]
    o2_id = subs[s2_id]["order_id"]

    # Pay Stall 1 only
    rzp1 = client.post(
        f"/customer/cafes/{s1_id}/payments/razorpay/order",
        json={"order_id": o1_id},
    ).get_json()["payment"]
    sig1 = PaymentService.compute_signature(rzp1["razorpay_order_id"], "pay_s1_part", "st1_secret_only")
    assert (
        client.post(
            f"/customer/cafes/{s1_id}/payments/razorpay/verify",
            json={
                "order_id": o1_id,
                "razorpay_order_id": rzp1["razorpay_order_id"],
                "razorpay_payment_id": "pay_s1_part",
                "razorpay_signature": sig1,
            },
        ).status_code
        == 200
    )

    # Unpaid Stall 2 order stays OUT of Stall 2 queue; switching Stall 2 to counter puts it into Stall 2 queue
    s2_queue_before = client.get("/stall/orders/queue", headers=auth_headers(t2)).get_json()["pending"]
    assert o2_id not in [o["order_id"] for o in s2_queue_before]

    sw_fc = client.post(
        f"/foodcourt/{fc_id}/orders/{both_online['fc_order_id']}/stalls/{o2_id}/switch-to-counter"
    )
    assert sw_fc.status_code == 200, sw_fc.get_json()
    sw_subs = {s["cafe_id"]: s for s in sw_fc.get_json()["food_court_order"]["sub_orders"]}
    assert sw_subs[s2_id]["payment_mode"] == "counter"

    s2_queue_after = client.get("/stall/orders/queue", headers=auth_headers(t2)).get_json()["pending"]
    assert o2_id in [o["order_id"] for o in s2_queue_after]


def test_subscription_billing_proration_commission_refund_and_idempotent_webhook(client, app):
    app.config["RAZORPAY_KEY_ID"] = "rzp_test_platform_billing"
    app.config["RAZORPAY_KEY_SECRET"] = "platform_billing_secret"
    app.config["RAZORPAY_WEBHOOK_SECRET"] = "platform_wh_billing_secret"
    app.config["RAZORPAY_MOCK_MODE"] = True

    super_tok = _create_super_admin_token(app, client, email="sub_root@platform.test")

    # Create two plans: Starter (₹1000, max 1 item, 5% commission) and Growth (₹2500, max 20 items, 5% commission)
    starter_res = client.post(
        "/superadmin/plans",
        headers=auth_headers(super_tok),
        json={
            "name": "Starter Comm",
            "price_monthly": 1000.0,
            "price_yearly": 10000.0,
            "commission_percent": 5.0,
            "limits": {"max_items": 1, "max_staff": 5, "max_tables": 5},
        },
    )
    assert starter_res.status_code == 201, starter_res.get_json()
    starter_id = starter_res.get_json()["plan"]["plan_id"]

    growth_res = client.post(
        "/superadmin/plans",
        headers=auth_headers(super_tok),
        json={
            "name": "Growth Comm",
            "price_monthly": 2500.0,
            "price_yearly": 25000.0,
            "commission_percent": 5.0,
            "limits": {"max_items": 20, "max_staff": 20, "max_tables": 20},
        },
    )
    assert growth_res.status_code == 201, growth_res.get_json()
    growth_id = growth_res.get_json()["plan"]["plan_id"]

    owner1, cafe1, item1 = _setup_cafe_with_item(
        client, cafe_name="Billing Cafe 1", email="bill1@cafe.test", price=100.0
    )
    owner2, _cafe2, _item2 = _setup_cafe_with_item(
        client, cafe_name="Billing Cafe 2", email="bill2@cafe.test", price=100.0
    )
    # Give cafe1 a completely different cafe gateway secret so we prove platform billing uses .env keys!
    _configure_and_verify_gateway(
        client, owner1, key_id="rzp_test_cafe1_own", key_secret="cafe1_own_secret"
    )

    # 1) Super admin assigns Starter -> invoice is PENDING, subscription awaits payment (past_due, NOT active!)
    assign_res = client.post(
        "/superadmin/subscriptions/assign",
        headers=auth_headers(super_tok),
        json={"cafe_id": cafe1, "plan_id": starter_id, "billing_cycle": "monthly"},
    )
    assert assign_res.status_code == 201, assign_res.get_json()
    sub = assign_res.get_json()["subscription"]
    inv = assign_res.get_json()["invoice"]
    assert inv["status"] == "pending"
    assert sub["status"] == "past_due"

    # Owner 1 views /owner/billing and sees pending invoice + platform gateway ready
    b_res = client.get("/owner/billing", headers=auth_headers(owner1))
    assert b_res.status_code == 200
    assert b_res.get_json()["platform_gateway"]["configured"] is True
    assert b_res.get_json()["platform_gateway"]["environment"] == "test"

    # Owner 2 CANNOT create payment order for Owner 1's invoice
    assert (
        client.post(
            f"/owner/billing/invoices/{inv['invoice_id']}/razorpay/order",
            headers=auth_headers(owner2),
        ).status_code
        == 404
    )

    # Owner 1 initiates payment -> receives platform Razorpay key, NEVER cafe1's own key
    ord_pay = client.post(
        f"/owner/billing/invoices/{inv['invoice_id']}/razorpay/order",
        headers=auth_headers(owner1),
    )
    assert ord_pay.status_code == 201, ord_pay.get_json()
    pay_payload = ord_pay.get_json()["payment"]
    assert pay_payload["razorpay_key_id"] == "rzp_test_platform_billing"

    # Attempting to verify with cafe1's secret (instead of platform secret) must fail
    wrong_plat_sig = PaymentService.compute_signature(
        pay_payload["razorpay_order_id"], "pay_sub_1", "cafe1_own_secret"
    )
    assert (
        client.post(
            f"/owner/billing/invoices/{inv['invoice_id']}/razorpay/verify",
            headers=auth_headers(owner1),
            json={
                "razorpay_order_id": pay_payload["razorpay_order_id"],
                "razorpay_payment_id": "pay_sub_1",
                "razorpay_signature": wrong_plat_sig,
            },
        ).status_code
        == 400
    )

    # Verify with platform secret -> activates subscription
    good_plat_sig = PaymentService.compute_signature(
        pay_payload["razorpay_order_id"], "pay_sub_1", "platform_billing_secret"
    )
    ver_sub = client.post(
        f"/owner/billing/invoices/{inv['invoice_id']}/razorpay/verify",
        headers=auth_headers(owner1),
        json={
            "razorpay_order_id": pay_payload["razorpay_order_id"],
            "razorpay_payment_id": "pay_sub_1",
            "razorpay_signature": good_plat_sig,
        },
    )
    assert ver_sub.status_code == 200, ver_sub.get_json()
    assert ver_sub.get_json()["invoice"]["status"] == "paid"
    assert ver_sub.get_json()["subscription"]["status"] == "active"

    # 2) Renewal preserves remaining days & duplicate platform webhook does NOT extend twice
    with app.app_context():
        sub_rec = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        sub_rec.current_period_start = datetime.now(timezone.utc) - timedelta(days=15)
        sub_rec.current_period_end = datetime.now(timezone.utc) + timedelta(days=15)
        db.session.commit()
        expected_before_end = sub_rec.current_period_end.replace(tzinfo=None)

    renew_res = client.post("/owner/billing/renew", headers=auth_headers(owner1), json={})
    assert renew_res.status_code in (200, 201), renew_res.get_json()
    ren_inv = renew_res.get_json()["invoice"]
    assert ren_inv["status"] == "pending"

    ren_ord = client.post(
        f"/owner/billing/invoices/{ren_inv['invoice_id']}/razorpay/order",
        headers=auth_headers(owner1),
    ).get_json()["payment"]

    wh_body = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_wh_sub_ren1",
                    "order_id": ren_ord["razorpay_order_id"],
                    "notes": {
                        "type": "subscription_invoice",
                        "invoice_id": str(ren_inv["invoice_id"]),
                    },
                }
            }
        },
    }
    raw_wh = __import__("json").dumps(wh_body).encode("utf-8")
    wh_sig = hmac.new(b"platform_wh_billing_secret", raw_wh, hashlib.sha256).hexdigest()

    wh1 = client.post(
        "/api/billing/razorpay/webhook",
        data=raw_wh,
        content_type="application/json",
        headers={"X-Razorpay-Signature": wh_sig},
    )
    assert wh1.status_code == 200
    assert wh1.get_json()["processed"] is True

    with app.app_context():
        sub_after_1 = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        end_after_1 = sub_after_1.current_period_end.replace(tzinfo=None)
        assert end_after_1 == expected_before_end + timedelta(days=30)

    # Duplicate platform webhook must be idempotent and NOT extend another 30 days!
    wh2 = client.post(
        "/api/billing/razorpay/webhook",
        data=raw_wh,
        content_type="application/json",
        headers={"X-Razorpay-Signature": wh_sig},
    )
    assert wh2.status_code == 200
    assert wh2.get_json()["already_processed"] is True
    with app.app_context():
        sub_after_2 = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        assert sub_after_2.current_period_end.replace(tzinfo=None) == end_after_1

    # 3) Plan upgrade prorates remaining Starter value and applies Growth only after payment
    with app.app_context():
        sub_rec = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        now = datetime.now(timezone.utc)
        sub_rec.current_period_start = now - timedelta(days=15)
        sub_rec.current_period_end = now + timedelta(days=15)
        db.session.commit()

    up_res = client.post(
        "/owner/billing/renew",
        headers=auth_headers(owner1),
        json={"plan_id": growth_id, "billing_cycle": "monthly", "effective": "auto"},
    )
    assert up_res.status_code in (200, 201), up_res.get_json()
    up_inv = up_res.get_json()["invoice"]
    assert up_inv["invoice_type"] == "plan_change"
    assert up_inv["proration_credit"] > 400.0  # ~500 credit for ~15 unused days of ₹1000 Starter
    assert up_inv["plan_amount"] == 2500.0
    assert up_inv["subtotal"] < 2500.0         # net subtotal reflects proration credit

    # Plan must STILL be Starter before paying the upgrade invoice!
    with app.app_context():
        assert Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first().plan_id == starter_id

    up_ord = client.post(
        f"/owner/billing/invoices/{up_inv['invoice_id']}/razorpay/order",
        headers=auth_headers(owner1),
    ).get_json()["payment"]
    up_sig = PaymentService.compute_signature(
        up_ord["razorpay_order_id"], "pay_up_1", "platform_billing_secret"
    )
    ver_up = client.post(
        f"/owner/billing/invoices/{up_inv['invoice_id']}/razorpay/verify",
        headers=auth_headers(owner1),
        json={
            "razorpay_order_id": up_ord["razorpay_order_id"],
            "razorpay_payment_id": "pay_up_1",
            "razorpay_signature": up_sig,
        },
    )
    assert ver_up.status_code == 200
    assert ver_up.get_json()["subscription"]["plan_id"] == growth_id

    # Downgrade (Growth -> Starter) waits until next cycle
    down_res = client.post(
        "/owner/billing/renew",
        headers=auth_headers(owner1),
        json={"plan_id": starter_id, "billing_cycle": "monthly", "effective": "auto"},
    )
    assert down_res.status_code in (200, 201)
    down_inv = down_res.get_json()["invoice"]
    assert down_inv is not None
    assert down_inv["invoice_type"] == "renewal"
    assert down_inv["status"] == "pending"
    assert down_res.get_json()["subscription"]["plan_id"] == growth_id
    assert down_res.get_json()["subscription"]["pending_plan_id"] == starter_id

    # 4) Commission calculation: excludes cancelled, refunded, unpaid, counter; credits post-invoice refund
    with app.app_context():
        db.session.get(Invoice, down_inv["invoice_id"]).status = "void"
        sub_rec = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        sub_rec.pending_plan_id = None
        sub_rec.pending_billing_cycle = None
        sub_rec.current_period_start = datetime.now(timezone.utc) - timedelta(days=25)
        sub_rec.current_period_end = datetime.now(timezone.utc) + timedelta(days=5)

        o_paid = Order(
            cafe_id=cafe1, token_date=datetime.now(timezone.utc).date(), token_no=1, token_label="T-001",
            pickup_code="1111", customer_name="P1", payment_mode="online", payment_status="paid",
            status="served", subtotal=1000.0, tax=0.0, total=1000.0,
        )
        o_cancelled = Order(
            cafe_id=cafe1, token_date=datetime.now(timezone.utc).date(), token_no=2, token_label="T-002",
            pickup_code="2222", customer_name="C1", payment_mode="online", payment_status="paid",
            status="cancelled", subtotal=500.0, tax=0.0, total=500.0,
        )
        o_refunded = Order(
            cafe_id=cafe1, token_date=datetime.now(timezone.utc).date(), token_no=3, token_label="T-003",
            pickup_code="3333", customer_name="R1", payment_mode="online", payment_status="refunded",
            status="served", subtotal=500.0, tax=0.0, total=500.0, refunded_at=datetime.now(timezone.utc),
        )
        o_unpaid = Order(
            cafe_id=cafe1, token_date=datetime.now(timezone.utc).date(), token_no=4, token_label="T-004",
            pickup_code="4444", customer_name="U1", payment_mode="online", payment_status="pending",
            status="pending", subtotal=500.0, tax=0.0, total=500.0,
        )
        o_counter = Order(
            cafe_id=cafe1, token_date=datetime.now(timezone.utc).date(), token_no=5, token_label="T-005",
            pickup_code="5555", customer_name="K1", payment_mode="counter", payment_status="paid",
            status="served", subtotal=500.0, tax=0.0, total=500.0,
        )
        db.session.add_all([o_paid, o_cancelled, o_refunded, o_unpaid, o_counter])
        db.session.commit()
        paid_order_id = o_paid.order_id

        summary1 = run_daily_subscription_billing(dry_run=False)
        assert summary1["invoices_created"] == 1
        ren_invoice = Invoice.query.filter_by(
            cafe_id=cafe1, invoice_type="renewal", status="pending"
        ).order_by(Invoice.invoice_id.desc()).first()
        assert ren_invoice is not None
        ren_invoice_id = ren_invoice.invoice_id
        assert float(ren_invoice.commission_order_gmv) == 1000.0
        assert ren_invoice.commission_orders_count == 1
        assert float(ren_invoice.commission_amount) == 50.0  # 5% of ₹1000 ONLY!
        assert float(ren_invoice.plan_amount) == 2500.0
        assert db.session.get(Order, paid_order_id).commission_invoice_id == ren_invoice.invoice_id

        # Re-running billing daily cron does NOT create a duplicate pending renewal invoice
        summary2 = run_daily_subscription_billing(dry_run=False)
        assert summary2["invoices_created"] == 0

    # Mark that renewal invoice paid via superadmin, then refund o_paid AFTER invoicing
    assert (
        client.patch(
            f"/superadmin/invoices/{ren_invoice_id}",
            headers=auth_headers(super_tok),
            json={"status": "paid"},
        ).status_code
        == 200
    )

    with app.app_context():
        o_paid_db = db.session.get(Order, paid_order_id)
        o_paid_db.payment_status = "refunded"
        o_paid_db.refunded_at = datetime.now(timezone.utc)

        sub_rec = Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first()
        sub_rec.current_period_end = datetime.now(timezone.utc) + timedelta(days=4)
        db.session.commit()

        summary3 = run_daily_subscription_billing(dry_run=False)
        assert summary3["invoices_created"] == 1
        next_inv = Invoice.query.filter_by(
            cafe_id=cafe1, invoice_type="renewal", status="pending"
        ).order_by(Invoice.invoice_id.desc()).first()
        assert float(next_inv.commission_amount) == 0.0
        assert float(next_inv.commission_adjustment_amount) == 50.0  # ₹50 clawback credit
        assert float(next_inv.subtotal) == 2450.0  # ₹2500 plan minus ₹50 refund credit
        assert db.session.get(Order, paid_order_id).commission_adjusted_invoice_id == next_inv.invoice_id

        # Grace period check: expired by 2 days with grace active -> past_due; advancing past grace -> expired
        now_grace = datetime.now(timezone.utc)
        sub_rec.current_period_end = now_grace - timedelta(days=2)
        sub_rec.grace_until = None
        db.session.commit()
        run_daily_subscription_billing(now=now_grace, dry_run=False)
        assert Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first().status == "past_due"

        run_daily_subscription_billing(now=now_grace + timedelta(days=10), dry_run=False)
        assert Subscription.query.filter_by(subscription_id=sub["subscription_id"]).first().status == "expired"

    # 5) Zero-commission plan charges subscription only + CLI command works
    zero_res = client.post(
        "/superadmin/plans",
        headers=auth_headers(super_tok),
        json={
            "name": "Zero Comm",
            "price_monthly": 1500.0,
            "price_yearly": 15000.0,
            "commission_percent": 0.0,
            "limits": {"max_items": 10, "max_staff": 10, "max_tables": 10},
        },
    )
    assert zero_res.status_code == 201
    zero_plan_id = zero_res.get_json()["plan"]["plan_id"]

    owner3, cafe3, _ = _setup_cafe_with_item(
        client, cafe_name="Zero Comm Cafe", email="zero@cafe.test", price=100.0
    )
    assign_zero = client.post(
        "/superadmin/subscriptions/assign",
        headers=auth_headers(super_tok),
        json={"cafe_id": cafe3, "plan_id": zero_plan_id, "billing_cycle": "monthly"},
    )
    assert assign_zero.status_code == 201
    z_sub = assign_zero.get_json()["subscription"]
    z_inv = assign_zero.get_json()["invoice"]
    assert (
        client.patch(
            f"/superadmin/invoices/{z_inv['invoice_id']}",
            headers=auth_headers(super_tok),
            json={"status": "paid"},
        ).status_code
        == 200
    )
    with app.app_context():
        z_order = Order(
            cafe_id=cafe3, token_date=datetime.now(timezone.utc).date(), token_no=1, token_label="Z-001",
            pickup_code="9999", customer_name="Z1", payment_mode="online", payment_status="paid",
            status="served", subtotal=2000.0, tax=0.0, total=2000.0,
        )
        z_sub_db = db.session.get(Subscription, z_sub["subscription_id"])
        z_sub_db.current_period_start = datetime.now(timezone.utc) - timedelta(days=25)
        z_sub_db.current_period_end = datetime.now(timezone.utc) + timedelta(days=5)
        db.session.add(z_order)
        db.session.commit()

        # Dry run via CLI reports candidate without mutating
        cli_dry = app.test_cli_runner().invoke(args=["billing-renewals", "--dry-run"])
        assert cli_dry.exit_code == 0, cli_dry.output
        assert (
            Invoice.query.filter_by(cafe_id=cafe3, invoice_type="renewal").count()
            == 0
        )

        # Real CLI run creates renewal invoice with 0 commission
        cli_real = app.test_cli_runner().invoke(args=["billing-renewals"])
        assert cli_real.exit_code == 0, cli_real.output
        z_ren = Invoice.query.filter_by(cafe_id=cafe3, invoice_type="renewal").first()
        assert z_ren is not None
        assert float(z_ren.commission_amount) == 0.0
        assert float(z_ren.plan_amount) == 1500.0
