import hashlib
import hmac
import uuid
from decimal import Decimal

import requests
from flask import current_app

from app.extensions import db
from app.models.cafe import Cafe
from app.models.order import Order
from app.utils.error_handlers import APIError, BadRequestError, ConflictError


class PaymentService:
    """Razorpay test-mode payment gateway abstraction."""

    RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders"

    @staticmethod
    def _get_credentials() -> tuple[str, str, bool]:
        key_id = (current_app.config.get("RAZORPAY_KEY_ID") or "").strip()
        key_secret = (current_app.config.get("RAZORPAY_KEY_SECRET") or "").strip()
        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        if not key_id or not key_secret:
            raise APIError(
                "Razorpay credentials are not configured", status_code=503
            )
        return key_id, key_secret, mock_mode

    @classmethod
    def create_gateway_order(cls, cafe: Cafe, order: Order) -> dict:
        if order.status == "cancelled":
            raise ConflictError("Cannot initiate payment for a cancelled order")
        if order.payment_status == "paid":
            raise ConflictError("Order is already paid")

        key_id, key_secret, mock_mode = cls._get_credentials()
        amount_subunits = int((Decimal(str(order.total)) * 100).to_integral_value())
        if amount_subunits <= 0:
            raise BadRequestError("Order total must be greater than zero for gateway payment")

        currency = (cafe.currency or "INR").upper()
        receipt = f"cafe_{cafe.cafe_id}_order_{order.order_id}"

        if mock_mode:
            rzp_order_id = f"order_mock_{order.order_id}_{uuid.uuid4().hex[:10]}"
            gateway_payload = {
                "id": rzp_order_id,
                "entity": "order",
                "amount": amount_subunits,
                "currency": currency,
                "receipt": receipt,
                "status": "created",
                "mock_mode": True,
            }
        else:
            try:
                response = requests.post(
                    cls.RAZORPAY_ORDERS_URL,
                    auth=(key_id, key_secret),
                    json={
                        "amount": amount_subunits,
                        "currency": currency,
                        "receipt": receipt,
                        "notes": {
                            "cafe_id": str(cafe.cafe_id),
                            "order_id": str(order.order_id),
                        },
                    },
                    timeout=10,
                )
            except requests.RequestException as exc:
                raise APIError(
                    f"Payment gateway unavailable: {exc}", status_code=502
                ) from exc

            if response.status_code not in (200, 201):
                raise APIError(
                    f"Razorpay order creation failed ({response.status_code})",
                    status_code=502,
                )
            gateway_payload = response.json()
            rzp_order_id = gateway_payload.get("id")

        order.razorpay_order_id = rzp_order_id
        if not order.payment_method:
            order.payment_method = "razorpay"
        db.session.commit()

        return {
            "order_id": order.order_id,
            "cafe_id": order.cafe_id,
            "razorpay_order_id": rzp_order_id,
            "razorpay_key_id": key_id,
            "amount": amount_subunits,
            "currency": currency,
            "gateway_order": gateway_payload,
        }

    @classmethod
    def compute_signature(cls, razorpay_order_id: str, razorpay_payment_id: str, key_secret: str) -> str:
        message = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
        return hmac.new(key_secret.encode("utf-8"), message, hashlib.sha256).hexdigest()

    @classmethod
    def verify_payment(
        cls,
        order: Order,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> Order:
        if order.status == "cancelled":
            raise ConflictError("Cannot verify payment for a cancelled order")

        _, key_secret, _ = cls._get_credentials()

        if order.razorpay_order_id and order.razorpay_order_id != razorpay_order_id:
            raise BadRequestError("razorpay_order_id does not match the order's gateway order")

        expected_sig = cls.compute_signature(
            razorpay_order_id, razorpay_payment_id, key_secret
        )
        if not hmac.compare_digest(expected_sig, razorpay_signature.strip()):
            order.payment_status = "failed"
            db.session.commit()
            raise BadRequestError("Invalid Razorpay payment signature")

        order.razorpay_order_id = razorpay_order_id
        order.razorpay_payment_id = razorpay_payment_id
        order.payment_status = "paid"
        order.payment_method = "razorpay"
        db.session.commit()
        return order
