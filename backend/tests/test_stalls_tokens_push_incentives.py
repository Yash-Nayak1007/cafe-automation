from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import threading
from types import SimpleNamespace

from flask_jwt_extended import create_access_token
from pywebpush import WebPushException

from app import create_app
from app.extensions import db
from app.models.cafe import Cafe
from app.models.order import Order
from app.models.platform import AuditLog, Plan
from app.models.push_subscription import PushSubscription
from app.models.user import User
from app.services.order_service import place_order
from app.services.payment_service import PaymentService
from tests.conftest import auth_headers, register_cafe_owner


def _create_super_admin_token(app, client, email="root@platform.test"):
    with app.app_context():
        admin = User(
            cafe_id=None,
            food_court_id=None,
            name="Super Root",
            email=email,
            role="admin",
            platform_role="super_admin",
            is_active=True,
        )
        admin.set_password("Admin@123")
        db.session.add(admin)
        db.session.commit()
    res = client.post("/superadmin/login", json={"email": email, "password": "Admin@123"})
    assert res.status_code == 200
    return res.get_json()["access_token"]


def _setup_food_court_with_stall(client, app, *, cafe_name="Spice Stall", owner_email="stall@fc.test"):
    super_token = _create_super_admin_token(app, client)
    fc_res = client.post(
        "/superadmin/food-courts",
        headers=auth_headers(super_token),
        json={"name": "Central Plaza FC"},
    )
    assert fc_res.status_code == 201
    fc_id = fc_res.get_json()["food_court"]["food_court_id"]

    reg = register_cafe_owner(
        client,
        cafe_name=cafe_name,
        owner_name="Stall Owner",
        email=owner_email,
        tax_percent=5.0,
    )
    stall_id = reg["cafe"]["cafe_id"]
    owner_token = reg["access_token"]

    assign_res = client.post(
        f"/superadmin/food-courts/{fc_id}/stalls",
        headers=auth_headers(super_token),
        json={"cafe_id": stall_id, "token_prefix": "S", "cuisine": "Street Food"},
    )
    assert assign_res.status_code == 201
    assert assign_res.get_json()["stall"]["outlet_type"] == "stall"

    cat_res = client.post(
        "/stall/categories",
        headers=auth_headers(owner_token),
        json={"name": "Mains"},
    )
    assert cat_res.status_code == 201
    cat_id = cat_res.get_json()["category"]["category_id"]

    item_res = client.post(
        "/stall/menu-items",
        headers=auth_headers(owner_token),
        json={
            "category_id": cat_id,
            "name": "Paneer Kathi Roll",
            "base_price": 200.0,
            "is_veg": True,
            "is_available": True,
        },
    )
    assert item_res.status_code == 201
    item_id = item_res.get_json()["menu_item"]["item_id"]
    return super_token, fc_id, stall_id, owner_token, item_id


def _configure_stall_gateway(
    client,
    owner_token: str,
    *,
    key_id: str = "rzp_test_stall123456",
    key_secret: str = "stall_secret_123456",
):
    save_res = client.put(
        "/owner/payment-gateway",
        headers=auth_headers(owner_token),
        json={"key_id": key_id, "key_secret": key_secret, "is_enabled": True},
    )
    assert save_res.status_code == 200, save_res.get_json()
    test_res = client.post(
        "/owner/payment-gateway/test",
        headers=auth_headers(owner_token),
    )
    assert test_res.status_code == 200, test_res.get_json()
    return key_id, key_secret


def test_stall_qr_endpoints_and_directory_separation(client, app):
    # Create one standalone cafe + one food court stall
    standalone = register_cafe_owner(
        client, cafe_name="Standalone Espresso", owner_name="Cafe Owner", email="cafe@only.test"
    )
    standalone_id = standalone["cafe"]["cafe_id"]

    super_token, fc_id, stall_id, stall_owner_token, _item_id = _setup_food_court_with_stall(
        client, app
    )

    # /customer/cafes lists standalone cafes only by default, excludes stalls
    dir_res = client.get("/customer/cafes")
    assert dir_res.status_code == 200
    cafe_ids = [c["cafe_id"] for c in dir_res.get_json()["cafes"]]
    assert standalone_id in cafe_ids
    assert stall_id not in cafe_ids

    # ?outlet_type=all includes both
    all_res = client.get("/customer/cafes?outlet_type=all")
    assert stall_id in [c["cafe_id"] for c in all_res.get_json()["cafes"]]

    # Public per-stall endpoints reuse /customer/cafes/<id>* cleanly
    stall_public = client.get(f"/customer/cafes/{stall_id}")
    assert stall_public.status_code == 200
    assert stall_public.get_json()["cafe"]["outlet_type"] == "stall"
    assert stall_public.get_json()["cafe"]["food_court"]["food_court_id"] == fc_id

    # Stall owner, food court manager, and super admin can view/download stall QR PNG
    qr_json = client.get("/stall/qr", headers=auth_headers(stall_owner_token))
    assert qr_json.status_code == 200
    assert qr_json.get_json()["qr_url"].endswith(f"/s/{stall_id}")

    stall_png = client.get("/stall/qr/png", headers=auth_headers(stall_owner_token))
    assert stall_png.status_code == 200
    assert stall_png.mimetype == "image/png"
    assert stall_png.data.startswith(b"\x89PNG")

    sa_png = client.get(
        f"/superadmin/cafes/{stall_id}/qr/png", headers=auth_headers(super_token)
    )
    assert sa_png.status_code == 200
    assert sa_png.data.startswith(b"\x89PNG")

    fc_qrs = client.get(
        f"/foodcourt/manage/stalls/qrs?food_court_id={fc_id}",
        headers=auth_headers(super_token),
    )
    assert fc_qrs.status_code == 200
    assert len(fc_qrs.get_json()["stalls"]) == 1
    assert fc_qrs.get_json()["stalls"][0]["qr_url"].endswith(f"/s/{stall_id}")


def test_stall_staff_limit_enforcement_and_plan_override(client, app):
    super_token, _fc_id, stall_id, owner_token, _ = _setup_food_court_with_stall(
        client, app, owner_email="limitowner@fc.test"
    )

    # Owner is user #1. Attempting to add a 2nd owner must fail (max 1 owner per stall)
    second_owner = client.post(
        "/stall/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Co Owner",
            "email": "coowner@fc.test",
            "password": "Password@123",
            "role": "owner",
        },
    )
    assert second_owner.status_code == 400
    assert "owner" in second_owner.get_json()["error"].lower()

    # Add 1st and 2nd staff -> reaches max 3 users (1 owner + 2 staff)
    s1 = client.post(
        "/stall/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Staff One",
            "email": "staff1@fc.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert s1.status_code == 201

    s2 = client.post(
        "/stall/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Staff Two",
            "email": "staff2@fc.test",
            "password": "Password@123",
            "role": "manager",
        },
    )
    assert s2.status_code == 201

    # 3rd staff (4th total user) must be rejected cleanly
    s3 = client.post(
        "/stall/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Staff Three",
            "email": "staff3@fc.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert s3.status_code == 400
    assert "3 users" in s3.get_json()["error"]

    # Configurable via Plan.limits["max_stall_users"] = 4 -> 3rd staff succeeds, 4th fails
    with app.app_context():
        plan = Plan(
            name="Stall Plus",
            slug="stall-plus",
            price_monthly=1500,
            price_yearly=15000,
            limits={"max_stall_users": 4, "max_stall_owners": 1, "max_items": 100, "max_staff": 4},
            feature_flags={"qr_ordering": True, "discounts": True},
        )
        db.session.add(plan)
        db.session.commit()
        plan_id = plan.plan_id

    assign_sub = client.post(
        "/superadmin/subscriptions/assign",
        headers=auth_headers(super_token),
        json={"cafe_id": stall_id, "plan_id": plan_id, "generate_invoice": False},
    )
    assert assign_sub.status_code == 201

    s3_retry = client.post(
        "/stall/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Staff Three",
            "email": "staff3@fc.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert s3_retry.status_code == 201

    s4_fail = client.post(
        "/stall/staff",
        headers=auth_headers(owner_token),
        json={
            "name": "Staff Four",
            "email": "staff4@fc.test",
            "password": "Password@123",
            "role": "staff",
        },
    )
    assert s4_fail.status_code == 402
    assert "4 users" in s4_fail.get_json()["error"]

    # Standalone cafes keep normal unlimited/plan-based limits (can add > 3 without stall cap)
    cafe = register_cafe_owner(
        client, cafe_name="Big Bistro", owner_name="Bistro Owner", email="bistro@cafe.test"
    )
    bistro_token = cafe["access_token"]
    for i in range(1, 5):
        res = client.post(
            "/owner/staff",
            headers=auth_headers(bistro_token),
            json={
                "name": f"Waiter {i}",
                "email": f"waiter{i}@cafe.test",
                "password": "Password@123",
                "role": "staff",
            },
        )
        assert res.status_code == 201


def test_token_uniqueness_under_concurrency_and_daily_reset(tmp_path, monkeypatch):
    db_file = tmp_path / "concurrency.sqlite"
    monkeypatch.setenv("TEST_DATABASE_URL", f"sqlite:///{db_file.as_posix()}?check_same_thread=False")
    app = create_app("testing")

    with app.app_context():
        db.create_all()
        client = app.test_client()
        _sa, _fc, s1_id, s1_token, item1_id = _setup_food_court_with_stall(
            client, app, cafe_name="Conc Stall 1", owner_email="c1@fc.test"
        )
        _configure_stall_gateway(client, s1_token, key_id="rzp_test_concstall1", key_secret="conc_secret_1")
        reg2 = register_cafe_owner(
            client, cafe_name="Conc Stall 2", owner_name="O2", email="c2@fc.test"
        )
        s2_id = reg2["cafe"]["cafe_id"]
        s2_token = reg2["access_token"]
        cat2 = client.post(
            "/owner/categories", headers=auth_headers(s2_token), json={"name": "Drinks"}
        ).get_json()["category"]["category_id"]
        item2_id = client.post(
            "/owner/menu-items",
            headers=auth_headers(s2_token),
            json={"category_id": cat2, "name": "Lassi", "base_price": 80.0},
        ).get_json()["menu_item"]["item_id"]

    # Spawn 8 concurrent order creations hitting Stall 1 simultaneously
    barrier = threading.Barrier(8)

    def _worker(idx: int):
        barrier.wait()
        with app.app_context():
            cafe = Cafe.query.filter_by(cafe_id=s1_id).first()
            ord_obj = place_order(
                cafe,
                {
                    "items": [{"item_id": item1_id, "quantity": 1}],
                    "customer_name": f"Guest {idx}",
                    "customer_phone": f"900000000{idx}",
                    "payment_mode": "online",
                },
            )
            return ord_obj.token_no, ord_obj.token_label

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(_worker, range(8)))

    token_nos = sorted(r[0] for r in results)
    token_labels = sorted(r[1] for r in results)
    assert token_nos == list(range(1, 9))
    assert token_labels == [f"S-{i:03d}" for i in range(1, 9)]

    # Verify independent counter for Stall 2 and daily reset when previous orders are yesterday
    with app.app_context():
        stall2 = Cafe.query.filter_by(cafe_id=s2_id).first()
        stall2.outlet_type = "stall"
        stall2.token_prefix = "T"
        yesterday_order = Order(
            cafe_id=s2_id,
            token_date=datetime.now(timezone.utc).date() - timedelta(days=1),
            token_no=99,
            token_label="T-099",
            pickup_code="1234",
            payment_mode="counter",
            status="served",
            subtotal=80,
            tax=4,
            total=84,
            payment_status="paid",
        )
        db.session.add(yesterday_order)
        db.session.commit()

        today_s2 = place_order(
            stall2,
            {
                "items": [{"item_id": item2_id, "quantity": 1}],
                "customer_name": "Morning Guest",
                "payment_mode": "counter",
            },
        )
        assert today_s2.token_no == 1
        assert today_s2.token_label == "T-001"


def test_pickup_verification_and_secure_handover(client, app):
    _sa, _fc, stall_id, owner_token, item_id = _setup_food_court_with_stall(
        client, app, owner_email="handover@fc.test"
    )
    # Also create a second stall to verify cross-stall lookup fails
    other_stall = register_cafe_owner(
        client, cafe_name="Other Stall", owner_name="Other", email="other@fc.test"
    )
    with app.app_context():
        c = Cafe.query.filter_by(cafe_id=other_stall["cafe"]["cafe_id"]).first()
        c.outlet_type = "stall"
        c.token_prefix = "Z"
        db.session.commit()
    other_token = other_stall["access_token"]

    # Place counter order with NO table_no (optional for stalls)
    order_res = client.post(
        f"/customer/cafes/{stall_id}/orders",
        json={
            "customer_name": "Kiran",
            "customer_phone": "9988776655",
            "payment_method": "counter",
            "payment_mode": "counter",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    )
    assert order_res.status_code == 201
    created = order_res.get_json()["order"]
    order_id = created["order_id"]
    token_label = created["token_label"]
    pickup_code = created["pickup_code"]
    assert token_label == "S-001"
    assert len(pickup_code) == 4 and pickup_code.isdigit()

    # Staff endpoints NEVER expose pickup_code
    staff_list = client.get("/stall/orders", headers=auth_headers(owner_token))
    assert staff_list.status_code == 200
    assert "pickup_code" not in staff_list.get_json()["orders"][0]

    queue_list = client.get("/stall/orders/queue", headers=auth_headers(owner_token))
    assert queue_list.status_code == 200
    assert "pickup_code" not in queue_list.get_json()["pending"][0]

    # Not ready yet -> verify & handover must fail
    not_ready_verify = client.post(
        "/stall/orders/verify-pickup",
        headers=auth_headers(owner_token),
        json={"token_label": token_label, "pickup_code": pickup_code},
    )
    assert not_ready_verify.status_code == 409

    not_ready_handover = client.patch(
        f"/stall/orders/{order_id}/handover",
        headers=auth_headers(owner_token),
    )
    assert not_ready_handover.status_code == 409

    # Move pending -> preparing -> ready
    assert (
        client.patch(
            f"/stall/orders/{order_id}/status",
            headers=auth_headers(owner_token),
            json={"status": "preparing"},
        ).status_code
        == 200
    )
    ready_res = client.patch(
        f"/stall/orders/{order_id}/status",
        headers=auth_headers(owner_token),
        json={"status": "ready"},
    )
    assert ready_res.status_code == 200
    assert ready_res.get_json()["order"]["ready_at"] is not None

    # Wrong stall cannot verify
    wrong_stall_res = client.post(
        "/stall/orders/verify-pickup",
        headers=auth_headers(other_token),
        json={"token_label": token_label, "pickup_code": pickup_code},
    )
    assert wrong_stall_res.status_code == 404

    # Wrong pickup code is rejected and logged in AuditLog
    wrong_code = "0000" if pickup_code != "0000" else "9999"
    wrong_res = client.post(
        "/stall/orders/verify-pickup",
        headers=auth_headers(owner_token),
        json={"token_label": token_label, "pickup_code": wrong_code},
    )
    assert wrong_res.status_code == 400
    with app.app_context():
        logs = AuditLog.query.filter_by(
            cafe_id=stall_id, action="pickup_verify_failed", target_id=order_id
        ).all()
        assert len(logs) == 1

    # Rate limit after 5 wrong attempts -> 429 on 5th & subsequent attempts
    for _ in range(3):
        assert (
            client.post(
                "/stall/orders/verify-pickup",
                headers=auth_headers(owner_token),
                json={"token_label": token_label, "pickup_code": wrong_code},
            ).status_code
            == 400
        )
    lock_res = client.post(
        "/stall/orders/verify-pickup",
        headers=auth_headers(owner_token),
        json={"token_label": token_label, "pickup_code": wrong_code},
    )
    assert lock_res.status_code == 429

    # Clear lock to test valid verification + unpaid counter handover enforcement
    with app.app_context():
        ord_row = Order.query.filter_by(order_id=order_id).first()
        ord_row.pickup_verify_attempts = 0
        ord_row.pickup_verify_locked_until = None
        db.session.commit()

    valid_verify = client.post(
        "/stall/orders/verify-pickup",
        headers=auth_headers(owner_token),
        json={"token_label": token_label, "pickup_code": pickup_code},
    )
    assert valid_verify.status_code == 200
    assert valid_verify.get_json()["requires_payment_collection"] is True
    assert "pickup_code" not in valid_verify.get_json()["order"]

    # Unpaid counter order cannot be handed over until payment collected
    unpaid_handover = client.patch(
        f"/stall/orders/{order_id}/handover",
        headers=auth_headers(owner_token),
    )
    assert unpaid_handover.status_code == 409
    assert "Collect counter payment" in unpaid_handover.get_json()["error"]

    # Collect counter payment then hand over
    collect_res = client.patch(
        f"/stall/orders/{order_id}/payment",
        headers=auth_headers(owner_token),
        json={"payment_status": "paid", "payment_method": "counter"},
    )
    assert collect_res.status_code == 200

    handover_res = client.patch(
        f"/stall/orders/{order_id}/handover",
        headers=auth_headers(owner_token),
    )
    assert handover_res.status_code == 200
    served_order = handover_res.get_json()["order"]
    assert served_order["status"] == "served"
    assert served_order["handed_over_at"] is not None
    assert served_order["handed_over_by"] is not None


def test_online_payment_incentive_server_pricing_and_priority_queue(client, app):
    _sa, _fc, stall_id, owner_token, item_id = _setup_food_court_with_stall(
        client, app, owner_email="pricing@fc.test"
    )
    # Increase item price to 300.00 cleanly
    assert (
        client.patch(
            f"/stall/menu-items/{item_id}",
            headers=auth_headers(owner_token),
            json={"base_price": 300.0},
        ).status_code
        == 200
    )

    # Configure percent incentive: 10% off capped at 25.00 + prioritise paid orders ON
    cfg_res = client.patch(
        "/stall/cafe",
        headers=auth_headers(owner_token),
        json={
            "online_incentive_type": "percent",
            "online_incentive_value": 10.0,
            "online_incentive_cap": 25.0,
            "prioritise_paid_orders": True,
        },
    )
    assert cfg_res.status_code == 200
    _kid, stall_secret = _configure_stall_gateway(
        client,
        owner_token,
        key_id="rzp_test_incstall123",
        key_secret="inc_stall_secret_123",
    )

    # Counter quote: subtotal=300, tax=5%=15, counter_total=315.0; online_total=(300-25)*1.05=288.75
    counter_q = client.post(
        f"/customer/cafes/{stall_id}/orders/quote",
        json={"payment_mode": "counter", "items": [{"item_id": item_id, "quantity": 1}]},
    )
    assert counter_q.status_code == 200
    cq = counter_q.get_json()["quote"]
    assert cq["total"] == 315.0
    assert cq["potential_online_discount"] == 25.0
    assert cq["online_total"] == 288.75
    assert cq["online_savings"] == 26.25

    # Place older counter order first (total 315.00)
    counter_ord = client.post(
        f"/customer/cafes/{stall_id}/orders",
        json={
            "customer_name": "Counter First",
            "payment_mode": "counter",
            "payment_method": "counter",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    ).get_json()["order"]
    assert counter_ord["total"] == 315.0

    # Place newer online order (server ignores any client price overrides and applies 25.00 discount)
    online_ord = client.post(
        f"/customer/cafes/{stall_id}/orders",
        json={
            "customer_name": "Online Priority",
            "payment_mode": "online",
            "payment_method": "razorpay",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    ).get_json()["order"]
    assert online_ord["online_discount_amount"] == 25.0
    assert online_ord["total"] == 288.75

    # Complete Razorpay verify in mock mode -> online order becomes PAID
    rzp_res = client.post(
        f"/customer/cafes/{stall_id}/payments/razorpay/order",
        json={"order_id": online_ord["order_id"]},
    )
    assert rzp_res.status_code == 201
    rzp_order_id = rzp_res.get_json()["payment"]["razorpay_order_id"]
    with app.app_context():
        sig = PaymentService.compute_signature(
            rzp_order_id, "pay_test_123", stall_secret
        )
    ver_res = client.post(
        f"/customer/cafes/{stall_id}/payments/razorpay/verify",
        json={
            "order_id": online_ord["order_id"],
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": "pay_test_123",
            "razorpay_signature": sig,
        },
    )
    assert ver_res.status_code == 200
    assert ver_res.get_json()["order"]["payment_status"] == "paid"

    # Paid online order must sort BEFORE older unpaid counter order in Stall Console queue!
    queue_res = client.get("/stall/orders/queue", headers=auth_headers(owner_token))
    assert queue_res.status_code == 200
    pending_ids = [o["order_id"] for o in queue_res.get_json()["pending"]]
    assert pending_ids == [online_ord["order_id"], counter_ord["order_id"]]

    today_res = client.get("/stall/today", headers=auth_headers(owner_token))
    assert today_res.status_code == 200
    assert today_res.get_json()["summary"]["order_count"] == 2
    assert today_res.get_json()["summary"]["paid_count"] == 1
    assert today_res.get_json()["summary"]["counter_count"] == 1


def test_ready_push_notification_trigger_410_cleanup_and_tv_display(client, app, monkeypatch):
    app.config["VAPID_PUBLIC_KEY"] = "BTestPublicKey123"
    app.config["VAPID_PRIVATE_KEY"] = "TestPrivateKey123"
    app.config["VAPID_SUBJECT"] = "mailto:alerts@test.local"

    _sa, fc_id, stall_id, owner_token, item_id = _setup_food_court_with_stall(
        client, app, owner_email="push@fc.test"
    )
    _, push_secret = _configure_stall_gateway(
        client,
        owner_token,
        key_id="rzp_test_pushstall123",
        key_secret="push_stall_secret_123",
    )

    vapid_res = client.get("/customer/push/vapid-public-key")
    assert vapid_res.status_code == 200
    assert vapid_res.get_json()["configured"] is True

    ord_res = client.post(
        f"/customer/cafes/{stall_id}/orders",
        json={
            "customer_name": "Push User",
            "payment_mode": "online",
            "payment_method": "razorpay",
            "items": [{"item_id": item_id, "quantity": 1}],
        },
    )
    assert ord_res.status_code == 201
    order_id = ord_res.get_json()["order"]["order_id"]
    token_label = ord_res.get_json()["order"]["token_label"]

    # Subscribe 2 browser endpoints without login
    for idx in (1, 2):
        sub_res = client.post(
            f"/customer/orders/{order_id}/push-subscribe",
            json={
                "endpoint": f"https://push.example.test/sub/{idx}",
                "keys": {"p256dh": f"key{idx}", "auth": f"auth{idx}"},
            },
        )
        assert sub_res.status_code == 201

    sent_calls = []

    def fake_webpush(subscription_info, data, vapid_private_key, vapid_claims):
        sent_calls.append({"endpoint": subscription_info["endpoint"], "data": json.loads(data)})
        if subscription_info["endpoint"].endswith("/2"):
            raise WebPushException("Subscription expired", response=SimpleNamespace(status_code=410))

    monkeypatch.setattr("app.services.notification_service.webpush", fake_webpush)

    # Pay the online order using this stall's own secret so kitchen can start preparing
    pay_ord = client.post(
        f"/customer/cafes/{stall_id}/payments/razorpay/order",
        json={"order_id": order_id},
    )
    assert pay_ord.status_code == 201
    rzp_order_id = pay_ord.get_json()["payment"]["razorpay_order_id"]
    with app.app_context():
        sig = PaymentService.compute_signature(rzp_order_id, "pay_push_001", push_secret)
    ver_ord = client.post(
        f"/customer/cafes/{stall_id}/payments/razorpay/verify",
        json={
            "order_id": order_id,
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": "pay_push_001",
            "razorpay_signature": sig,
        },
    )
    assert ver_ord.status_code == 200

    # Mark preparing -> ready
    assert (
        client.patch(
            f"/stall/orders/{order_id}/status",
            headers=auth_headers(owner_token),
            json={"status": "preparing"},
        ).status_code
        == 200
    )
    ready_res = client.patch(
        f"/stall/orders/{order_id}/status",
        headers=auth_headers(owner_token),
        json={"status": "ready"},
    )
    assert ready_res.status_code == 200

    assert len(sent_calls) == 2
    assert f"Order {token_label} is ready at Spice Stall" in sent_calls[0]["data"]["body"]

    # 410 endpoint (/2) must have been deleted automatically; valid endpoint (/1) remains
    with app.app_context():
        remaining = PushSubscription.query.filter_by(order_id=order_id).all()
        assert len(remaining) == 1
        assert remaining[0].endpoint.endswith("/1")

    # TV Now Ready Display lists the ready token cleanly without exposing pickup_code
    tv_res = client.get(f"/foodcourt/{fc_id}/display")
    assert tv_res.status_code == 200
    ready_tokens = tv_res.get_json()["ready_orders"]
    assert len(ready_tokens) == 1
    assert ready_tokens[0]["token_label"] == token_label
    assert "pickup_code" not in ready_tokens[0]

    # Mark order served -> removes remaining push subscriptions automatically
    assert (
        client.patch(
            f"/stall/orders/{order_id}/status",
            headers=auth_headers(owner_token),
            json={"status": "served"},
        ).status_code
        == 200
    )
    with app.app_context():
        assert PushSubscription.query.filter_by(order_id=order_id).count() == 0
