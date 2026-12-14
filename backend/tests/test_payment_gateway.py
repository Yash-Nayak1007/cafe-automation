import hashlib
import hmac
import json
from unittest.mock import Mock, patch

from app.services.payment_service import PaymentService
from tests.conftest import auth_headers, register_cafe_owner


def _create_cafe_with_item_and_order(client):
    reg = register_cafe_owner(
        client,
        cafe_name="Gateway Roast",
        owner_name="Maya",
        email="maya@gateway.test",
        tax_percent=5.0,
    )
    token = reg["access_token"]
    cafe_id = reg["cafe"]["cafe_id"]

    cat_res = client.post(
        "/owner/categories",
        headers=auth_headers(token),
        json={"name": "Coffee", "display_order": 1, "is_active": True},
    )
    assert cat_res.status_code == 201
    cat_id = cat_res.get_json()["category"]["category_id"]

    item_res = client.post(
        "/owner/menu-items",
        headers=auth_headers(token),
        json={
            "category_id": cat_id,
            "name": "Cold Brew",
            "base_price": 200.0,
            "is_veg": True,
            "is_available": True,
        },
    )
    assert item_res.status_code == 201
    item_id = item_res.get_json()["menu_item"]["item_id"]

    order_res = client.post(
        f"/customer/cafes/{cafe_id}/orders",
        json={
            "table_no": "3",
            "customer_name": "Karan",
            "customer_phone": "9876543210",
            "payment_method": "razorpay",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    )
    assert order_res.status_code == 201
    order = order_res.get_json()["order"]
    return token, cafe_id, order


def test_gateway_status_endpoints(client, app):
    res = client.get("/customer/payments/razorpay/status")
    assert res.status_code == 200
    gw = res.get_json()["gateway"]
    assert gw["provider"] == "razorpay"
    assert gw["mock_mode"] is True
    assert gw["live_checkout_ready"] is False

    fc_res = client.get("/foodcourt/payments/razorpay/status")
    assert fc_res.status_code == 200
    assert fc_res.get_json()["gateway"] == gw

    app.config["RAZORPAY_MOCK_MODE"] = False
    app.config["RAZORPAY_KEY_ID"] = "rzp_test_livekey12345"
    app.config["RAZORPAY_KEY_SECRET"] = "live_secret_12345"

    live_res = client.get("/customer/payments/razorpay/status")
    assert live_res.status_code == 200
    live_gw = live_res.get_json()["gateway"]
    assert live_gw["configured"] is True
    assert live_gw["mock_mode"] is False
    assert live_gw["live_checkout_ready"] is True
    assert live_gw["environment"] == "test"


def test_live_mode_razorpay_order_creation_verify_failure_and_replay_protection(client, app):
    _, cafe_id, order = _create_cafe_with_item_and_order(client)
    order_id = order["order_id"]

    app.config["RAZORPAY_MOCK_MODE"] = False
    app.config["RAZORPAY_KEY_ID"] = "rzp_test_realkey12345"
    app.config["RAZORPAY_KEY_SECRET"] = "real_secret_xyz987"

    # Security guard: verifying before creating a gateway order must fail (400)
    pre_sig = PaymentService.compute_signature(
        "order_fake_1", "pay_fake_1", app.config["RAZORPAY_KEY_SECRET"]
    )
    replay_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/verify",
        json={
            "order_id": order_id,
            "razorpay_order_id": "order_fake_1",
            "razorpay_payment_id": "pay_fake_1",
            "razorpay_signature": pre_sig,
        },
    )
    assert replay_res.status_code == 400

    # Mock Razorpay API 401 error
    bad_resp = Mock(status_code=401)
    bad_resp.json.return_value = {"error": {"description": "Authentication failed"}}
    with patch("app.services.payment_service.requests.post", return_value=bad_resp):
        auth_fail = client.post(
            f"/customer/cafes/{cafe_id}/payments/razorpay/order",
            json={"order_id": order_id},
        )
        assert auth_fail.status_code == 502
        assert "authentication failed" in auth_fail.get_json()["error"].lower()

    # Mock Razorpay Orders API v1 success
    rzp_order_id = "order_live_RZP12345"
    ok_resp = Mock(status_code=200)
    ok_resp.json.return_value = {
        "id": rzp_order_id,
        "entity": "order",
        "amount": 21000,
        "currency": "INR",
        "receipt": f"cafe_{cafe_id}_order_{order_id}",
        "status": "created",
    }
    with patch("app.services.payment_service.requests.post", return_value=ok_resp) as mock_post:
        gw_res = client.post(
            f"/customer/cafes/{cafe_id}/payments/razorpay/order",
            json={"order_id": order_id},
        )
        assert gw_res.status_code == 201
        payment = gw_res.get_json()["payment"]
        assert payment["razorpay_order_id"] == rzp_order_id
        assert payment["razorpay_key_id"] == "rzp_test_realkey12345"
        assert payment["amount"] == 21000
        assert payment["currency"] == "INR"
        assert "mock_mode" not in payment["gateway_order"]
        mock_post.assert_called_once()

    # Record failed payment attempt from Checkout modal
    fail_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/failed",
        json={"order_id": order_id, "razorpay_order_id": rzp_order_id, "reason": "Card declined"},
    )
    assert fail_res.status_code == 200
    assert fail_res.get_json()["order"]["payment_status"] == "failed"

    # Retry order creation resets payment_status to pending
    rzp_order_id_retry = "order_live_RZP67890"
    ok_resp_retry = Mock(status_code=200)
    ok_resp_retry.json.return_value = {
        "id": rzp_order_id_retry,
        "entity": "order",
        "amount": 21000,
        "currency": "INR",
        "status": "created",
    }
    with patch("app.services.payment_service.requests.post", return_value=ok_resp_retry):
        retry_gw = client.post(
            f"/customer/cafes/{cafe_id}/payments/razorpay/order",
            json={"order_id": order_id},
        )
        assert retry_gw.status_code == 201

    # Verify with valid HMAC signature
    rzp_payment_id = "pay_live_ABC999"
    valid_sig = PaymentService.compute_signature(
        rzp_order_id_retry, rzp_payment_id, app.config["RAZORPAY_KEY_SECRET"]
    )
    verify_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/verify",
        json={
            "order_id": order_id,
            "razorpay_order_id": rzp_order_id_retry,
            "razorpay_payment_id": rzp_payment_id,
            "razorpay_signature": valid_sig,
        },
    )
    assert verify_res.status_code == 200
    verified_order = verify_res.get_json()["order"]
    assert verified_order["payment_status"] == "paid"
    assert verified_order["razorpay_payment_id"] == rzp_payment_id

    # Idempotent verify with same payment id succeeds
    idem_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/verify",
        json={
            "order_id": order_id,
            "razorpay_order_id": rzp_order_id_retry,
            "razorpay_payment_id": rzp_payment_id,
            "razorpay_signature": valid_sig,
        },
    )
    assert idem_res.status_code == 200

    # Different payment id on already-paid order returns 409
    other_sig = PaymentService.compute_signature(
        rzp_order_id_retry, "pay_live_OTHER", app.config["RAZORPAY_KEY_SECRET"]
    )
    dup_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/verify",
        json={
            "order_id": order_id,
            "razorpay_order_id": rzp_order_id_retry,
            "razorpay_payment_id": "pay_live_OTHER",
            "razorpay_signature": other_sig,
        },
    )
    assert dup_res.status_code == 409


def test_razorpay_webhook_verifies_signature_and_updates_order(client, app):
    _, cafe_id, order = _create_cafe_with_item_and_order(client)
    order_id = order["order_id"]

    gw_res = client.post(
        f"/customer/cafes/{cafe_id}/payments/razorpay/order",
        json={"order_id": order_id},
    )
    assert gw_res.status_code == 201
    rzp_order_id = gw_res.get_json()["payment"]["razorpay_order_id"]

    webhook_secret = "whsec_test_secret_123"
    app.config["RAZORPAY_WEBHOOK_SECRET"] = webhook_secret

    raw_payload = json.dumps(
        {
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": "pay_wh_001",
                        "order_id": rzp_order_id,
                    }
                }
            },
        }
    ).encode("utf-8")

    bad_wh = client.post(
        "/customer/payments/razorpay/webhook",
        data=raw_payload,
        content_type="application/json",
        headers={"X-Razorpay-Signature": "invalid"},
    )
    assert bad_wh.status_code == 400

    sig = hmac.new(webhook_secret.encode("utf-8"), raw_payload, hashlib.sha256).hexdigest()
    ok_wh = client.post(
        "/customer/payments/razorpay/webhook",
        data=raw_payload,
        content_type="application/json",
        headers={"X-Razorpay-Signature": sig},
    )
    assert ok_wh.status_code == 200
    assert ok_wh.get_json()["processed"] is True

    fetched = client.get(f"/customer/cafes/{cafe_id}/orders/{order_id}").get_json()["order"]
    assert fetched["payment_status"] == "paid"
    assert fetched["razorpay_payment_id"] == "pay_wh_001"
