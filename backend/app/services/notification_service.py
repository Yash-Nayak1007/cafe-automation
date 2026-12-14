import json

from flask import current_app
from pywebpush import WebPushException, webpush

from app.extensions import db
from app.models.cafe import Cafe
from app.models.order import Order
from app.models.push_subscription import PushSubscription
from app.utils.error_handlers import BadRequestError, ConflictError, NotFoundError


def subscribe_order_push(
    *,
    order_id: int,
    endpoint: str | None = None,
    p256dh: str | None = None,
    auth: str | None = None,
    platform: str = "web",
    fcm_token: str | None = None,
) -> PushSubscription:
    """Register or update a Web Push or mobile FCM push subscription for an active order."""
    order = Order.query.filter_by(order_id=order_id).first()
    if order is None:
        raise NotFoundError("Order not found")
    if order.status in ("served", "cancelled"):
        raise ConflictError("Cannot subscribe to notifications for a completed or cancelled order")

    clean_platform = (platform or "web").strip().lower()
    if clean_platform not in ("web", "android", "ios"):
        clean_platform = "web"

    clean_endpoint = endpoint.strip() if isinstance(endpoint, str) and endpoint.strip() else None
    clean_p256dh = p256dh.strip() if isinstance(p256dh, str) and p256dh.strip() else None
    clean_auth = auth.strip() if isinstance(auth, str) and auth.strip() else None
    clean_fcm = fcm_token.strip() if isinstance(fcm_token, str) and fcm_token.strip() else None

    if clean_platform == "web" and not (clean_endpoint and clean_p256dh and clean_auth):
        raise BadRequestError(
            "Web Push subscription requires 'endpoint', 'p256dh', and 'auth' keys"
        )
    if clean_platform in ("android", "ios") and not (clean_fcm or clean_endpoint):
        raise BadRequestError("Mobile push subscription requires 'fcm_token' or 'endpoint'")

    existing = None
    if clean_endpoint:
        existing = PushSubscription.query.filter_by(
            order_id=order_id, endpoint=clean_endpoint
        ).first()
    elif clean_fcm:
        existing = PushSubscription.query.filter_by(
            order_id=order_id, fcm_token=clean_fcm
        ).first()

    if existing is not None:
        existing.p256dh = clean_p256dh or existing.p256dh
        existing.auth = clean_auth or existing.auth
        existing.platform = clean_platform
        existing.fcm_token = clean_fcm or existing.fcm_token
        db.session.commit()
        return existing

    sub = PushSubscription(
        order_id=order_id,
        endpoint=clean_endpoint,
        p256dh=clean_p256dh,
        auth=clean_auth,
        platform=clean_platform,
        fcm_token=clean_fcm,
    )
    db.session.add(sub)
    db.session.commit()
    return sub


def cleanup_order_push_subscriptions(order_id: int) -> int:
    """Remove all stored push subscriptions for a completed or cancelled order."""
    deleted = PushSubscription.query.filter_by(order_id=order_id).delete(
        synchronize_session=False
    )
    return int(deleted or 0)


def notify_order_ready(order: Order) -> dict:
    """Send Web Push notifications for an order that just became 'ready'."""
    cafe = order.cafe or Cafe.query.filter_by(cafe_id=order.cafe_id).first()
    stall_name = cafe.name if cafe else f"Stall #{order.cafe_id}"
    token_label = order.token_label or f"#{order.order_id}"
    message_text = f"Order {token_label} is ready at {stall_name}"

    subs = PushSubscription.query.filter_by(order_id=order.order_id).all()
    if not subs:
        return {"sent": 0, "removed": 0, "message": message_text}

    vapid_private_key = (current_app.config.get("VAPID_PRIVATE_KEY") or "").strip()
    vapid_subject = (
        current_app.config.get("VAPID_SUBJECT") or "mailto:support@cafe-automation.local"
    ).strip()

    route_prefix = "s" if (cafe and cafe.is_stall) else "c"
    target_url = (
        f"/fc/{cafe.food_court_id}/orders/{order.fc_order_id}"
        if (order.fc_order_id and cafe and cafe.food_court_id)
        else f"/{route_prefix}/{order.cafe_id}/orders/{order.order_id}"
    )

    payload = json.dumps(
        {
            "title": "Your Order is Ready!",
            "body": message_text,
            "token_label": token_label,
            "stall_name": stall_name,
            "order_id": order.order_id,
            "cafe_id": order.cafe_id,
            "url": target_url,
        }
    )

    sent = 0
    removed = 0

    for sub in subs:
        if not (sub.endpoint and sub.p256dh and sub.auth):
            continue
        if not vapid_private_key:
            current_app.logger.info(
                "Skipping Web Push dispatch for order_id=%s (VAPID_PRIVATE_KEY not configured)",
                order.order_id,
            )
            continue

        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=payload,
                vapid_private_key=vapid_private_key,
                vapid_claims={"sub": vapid_subject},
            )
            sent += 1
        except WebPushException as exc:
            status_code = exc.response.status_code if exc.response is not None else None
            if status_code in (404, 410):
                db.session.delete(sub)
                removed += 1
            else:
                current_app.logger.warning(
                    "WebPush failed for order_id=%s status=%s error=%s",
                    order.order_id,
                    status_code,
                    str(exc),
                )
        except Exception as exc:
            current_app.logger.warning(
                "Unexpected WebPush error for order_id=%s: %s",
                order.order_id,
                str(exc),
            )

    if removed > 0:
        db.session.commit()

    return {"sent": sent, "removed": removed, "message": message_text}
