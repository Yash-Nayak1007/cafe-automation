import hashlib
import hmac
import json
import uuid
from decimal import Decimal
from pathlib import Path

import razorpay
import requests
from dotenv import dotenv_values
from flask import current_app
from razorpay.errors import SignatureVerificationError

from app.config import _parse_bool
from app.extensions import db
from app.models.cafe import Cafe
from app.models.order import Order
from app.utils.error_handlers import APIError, BadRequestError, ConflictError


class PaymentService:
    """Razorpay payment gateway service (Orders API v1 + HMAC verification)."""

    RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders"
    _PLACEHOLDER_VALUES = {"rzp_test_your_key_id", "your_razorpay_test_secret"}

    @classmethod
    def _sync_dev_env_config(cls) -> None:
        """Refresh Razorpay settings from .env in development so edits work without manual restart."""
        if not current_app.config.get("_ENV_AUTO_REFRESH") or current_app.testing:
            return
        raw_path = current_app.config.get("_ENV_FILE_PATH")
        if not raw_path:
            return
        env_path = Path(raw_path)
        if not env_path.is_file():
            return
        env_vals = dotenv_values(env_path)
        if "RAZORPAY_KEY_ID" in env_vals and env_vals["RAZORPAY_KEY_ID"] is not None:
            current_app.config["RAZORPAY_KEY_ID"] = env_vals["RAZORPAY_KEY_ID"]
        if "RAZORPAY_KEY_SECRET" in env_vals and env_vals["RAZORPAY_KEY_SECRET"] is not None:
            current_app.config["RAZORPAY_KEY_SECRET"] = env_vals["RAZORPAY_KEY_SECRET"]
        if "RAZORPAY_MOCK_MODE" in env_vals:
            current_app.config["RAZORPAY_MOCK_MODE"] = _parse_bool(
                env_vals["RAZORPAY_MOCK_MODE"], default=False
            )
        if "RAZORPAY_WEBHOOK_SECRET" in env_vals and env_vals["RAZORPAY_WEBHOOK_SECRET"] is not None:
            current_app.config["RAZORPAY_WEBHOOK_SECRET"] = env_vals["RAZORPAY_WEBHOOK_SECRET"]

    @classmethod
    def get_gateway_status(cls) -> dict:
        cls._sync_dev_env_config()
        key_id = (current_app.config.get("RAZORPAY_KEY_ID") or "").strip()
        key_secret = (current_app.config.get("RAZORPAY_KEY_SECRET") or "").strip()
        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        webhook_secret = (current_app.config.get("RAZORPAY_WEBHOOK_SECRET") or "").strip()

        has_real_keys = bool(
            key_id
            and key_secret
            and key_id not in cls._PLACEHOLDER_VALUES
            and key_secret not in cls._PLACEHOLDER_VALUES
        )
        if key_id.startswith("rzp_test_"):
            environment = "test"
        elif key_id.startswith("rzp_live_"):
            environment = "live"
        else:
            environment = "unconfigured"

        return {
            "provider": "razorpay",
            "configured": has_real_keys or mock_mode,
            "mock_mode": mock_mode,
            "live_checkout_ready": has_real_keys and not mock_mode,
            "environment": environment if has_real_keys else "unconfigured",
            "webhook_configured": bool(webhook_secret),
        }

    @classmethod
    def _get_credentials(cls) -> tuple[str, str, bool]:
        cls._sync_dev_env_config()
        key_id = (current_app.config.get("RAZORPAY_KEY_ID") or "").strip()
        key_secret = (current_app.config.get("RAZORPAY_KEY_SECRET") or "").strip()
        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        if not key_id or not key_secret:
            raise APIError(
                "Razorpay credentials are not configured", status_code=503
            )
        if not mock_mode and (
            key_id in cls._PLACEHOLDER_VALUES or key_secret in cls._PLACEHOLDER_VALUES
        ):
            raise APIError(
                "Razorpay credentials are still set to example placeholders", status_code=503
            )
        return key_id, key_secret, mock_mode

    @classmethod
    def create_remote_or_mock_order(
        cls,
        *,
        amount_decimal: Decimal | float | int | str | None = None,
        amount_paise: int | None = None,
        currency: str = "INR",
        receipt: str = "",
        notes: dict[str, str] | None = None,
        mock_order_id: str = "",
        auth_error_status: int = 502,
        api_error_status: int = 502,
    ) -> tuple[str, str, int, str, dict]:
        key_id, key_secret, mock_mode = cls._get_credentials()
        if amount_paise is not None:
            amount_subunits = int(amount_paise)
        elif amount_decimal is not None:
            amount_subunits = int((Decimal(str(amount_decimal)) * 100).to_integral_value())
        else:
            raise BadRequestError("Order amount is required for gateway payment")

        if amount_subunits < 100:
            raise BadRequestError(
                "Order amount must be at least 100 paise (1.00) for gateway payment"
            )

        normalized_currency = (currency or "INR").strip().upper()
        if len(normalized_currency) != 3 or not normalized_currency.isalpha():
            raise BadRequestError("Currency must be a valid 3-letter ISO code")

        truncated_receipt = (receipt or f"rcpt_{uuid.uuid4().hex[:16]}")[:40]
        resolved_notes = notes or {}

        if mock_mode:
            rzp_order_id = mock_order_id or f"order_mock_{uuid.uuid4().hex[:12]}"
            gateway_payload = {
                "id": rzp_order_id,
                "entity": "order",
                "amount": amount_subunits,
                "currency": normalized_currency,
                "receipt": truncated_receipt,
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
                        "currency": normalized_currency,
                        "receipt": truncated_receipt,
                        "notes": resolved_notes,
                    },
                    timeout=15,
                )
            except requests.RequestException as exc:
                raise APIError(
                    f"Payment gateway unavailable: {exc}", status_code=api_error_status
                ) from exc

            if response.status_code not in (200, 201):
                err_desc = None
                try:
                    err_desc = (response.json().get("error") or {}).get("description")
                except ValueError:
                    err_desc = None

                if response.status_code == 401:
                    raise APIError(
                        "Razorpay authentication failed. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
                        status_code=auth_error_status,
                    )
                detail = f": {err_desc}" if err_desc else ""
                raise APIError(
                    f"Razorpay order creation failed ({response.status_code}){detail}",
                    status_code=api_error_status,
                )

            try:
                gateway_payload = response.json()
            except ValueError as exc:
                raise APIError(
                    "Razorpay returned an unreadable response", status_code=api_error_status
                ) from exc

            rzp_order_id = gateway_payload.get("id")
            if not rzp_order_id:
                raise APIError(
                    "Razorpay order creation response missing order id", status_code=api_error_status
                )

        return key_id, rzp_order_id, amount_subunits, normalized_currency, gateway_payload

    @classmethod
    def create_direct_order(
        cls,
        *,
        amount_paise: int,
        currency: str = "INR",
        receipt: str | None = None,
        notes: dict[str, str] | None = None,
    ) -> dict:
        """Create a standalone Razorpay order from an amount in paise."""
        key_id, rzp_order_id, amount_subunits, normalized_currency, gateway_payload = (
            cls.create_remote_or_mock_order(
                amount_paise=amount_paise,
                currency=currency,
                receipt=receipt or f"rcpt_{uuid.uuid4().hex[:16]}",
                notes=notes,
                mock_order_id=f"order_mock_{uuid.uuid4().hex[:12]}",
                auth_error_status=401,
                api_error_status=500,
            )
        )
        return {
            "order_id": rzp_order_id,
            "razorpay_order_id": rzp_order_id,
            "key_id": key_id,
            "razorpay_key_id": key_id,
            "amount": amount_subunits,
            "currency": normalized_currency,
            "receipt": gateway_payload.get("receipt"),
        }

    @classmethod
    def create_gateway_order(cls, cafe: Cafe, order: Order) -> dict:
        if order.status == "cancelled":
            raise ConflictError("Cannot initiate payment for a cancelled order")
        if order.payment_status == "paid":
            raise ConflictError("Order is already paid")

        key_id, rzp_order_id, amount_subunits, currency, gateway_payload = (
            cls.create_remote_or_mock_order(
                amount_decimal=order.total,
                currency=cafe.currency or "INR",
                receipt=f"cafe_{cafe.cafe_id}_order_{order.order_id}",
                notes={
                    "cafe_id": str(cafe.cafe_id),
                    "order_id": str(order.order_id),
                },
                mock_order_id=f"order_mock_{order.order_id}_{uuid.uuid4().hex[:10]}",
            )
        )

        order.razorpay_order_id = rzp_order_id
        if order.payment_status == "failed":
            order.payment_status = "pending"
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
    def compute_signature(
        cls, razorpay_order_id: str, razorpay_payment_id: str, key_secret: str
    ) -> str:
        message = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
        return hmac.new(key_secret.encode("utf-8"), message, hashlib.sha256).hexdigest()

    @classmethod
    def is_valid_signature(
        cls,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
        key_secret: str,
    ) -> bool:
        if (
            not razorpay_order_id
            or not razorpay_payment_id
            or not razorpay_signature
            or not key_secret
        ):
            return False
        message = f"{razorpay_order_id}|{razorpay_payment_id}"
        try:
            return bool(
                razorpay.Utility().verify_signature(
                    message, razorpay_signature.strip(), key_secret
                )
            )
        except SignatureVerificationError:
            return False

    @classmethod
    def verify_direct_signature(
        cls,
        *,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> dict:
        """Verify standalone Razorpay payment signature without modifying order tables."""
        _, key_secret, _ = cls._get_credentials()
        if not cls.is_valid_signature(
            razorpay_order_id, razorpay_payment_id, razorpay_signature, key_secret
        ):
            raise BadRequestError("Invalid Razorpay payment signature")
        return {
            "success": True,
            "verified": True,
            "order_id": razorpay_order_id,
            "payment_id": razorpay_payment_id,
        }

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

        if not order.razorpay_order_id or order.razorpay_order_id != razorpay_order_id:
            raise BadRequestError(
                "razorpay_order_id does not match the order's gateway order"
            )

        if order.payment_status == "paid":
            if order.razorpay_payment_id == razorpay_payment_id:
                return order
            raise ConflictError("Order is already paid")

        if not cls.is_valid_signature(
            razorpay_order_id, razorpay_payment_id, razorpay_signature, key_secret
        ):
            order.payment_status = "failed"
            db.session.commit()
            raise BadRequestError("Invalid Razorpay payment signature")

        order.razorpay_order_id = razorpay_order_id
        order.razorpay_payment_id = razorpay_payment_id
        order.payment_status = "paid"
        order.payment_method = "razorpay"
        order.payment_mode = "online"
        db.session.commit()
        return order

    @classmethod
    def mark_payment_failed(
        cls, order: Order, *, razorpay_order_id: str | None = None
    ) -> Order:
        if order.status == "cancelled":
            raise ConflictError("Cannot update payment for a cancelled order")
        if order.payment_status == "paid":
            return order
        if (
            razorpay_order_id
            and order.razorpay_order_id
            and order.razorpay_order_id != razorpay_order_id
        ):
            raise BadRequestError(
                "razorpay_order_id does not match the order's gateway order"
            )

        order.payment_status = "failed"
        if not order.payment_method:
            order.payment_method = "razorpay"
        db.session.commit()
        return order

    @classmethod
    def handle_webhook(cls, raw_body: bytes, signature: str | None) -> dict:
        cls._sync_dev_env_config()
        webhook_secret = (current_app.config.get("RAZORPAY_WEBHOOK_SECRET") or "").strip()
        if not webhook_secret:
            raise APIError(
                "Razorpay webhook secret is not configured", status_code=503
            )
        if not signature:
            raise BadRequestError("Missing X-Razorpay-Signature header")

        expected = hmac.new(
            webhook_secret.encode("utf-8"), raw_body, hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected, signature.strip()):
            raise BadRequestError("Invalid Razorpay webhook signature")

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise BadRequestError("Invalid JSON webhook payload") from exc

        event = payload.get("event") or ""
        event_payload = payload.get("payload") or {}
        payment_entity = (event_payload.get("payment") or {}).get("entity") or {}
        order_entity = (event_payload.get("order") or {}).get("entity") or {}

        rzp_order_id = payment_entity.get("order_id") or order_entity.get("id")
        rzp_payment_id = payment_entity.get("id")
        if not rzp_order_id:
            return {"processed": False, "event": event}

        from app.models.food_court import FoodCourtOrder

        fc_order = FoodCourtOrder.query.filter_by(razorpay_order_id=rzp_order_id).first()
        if fc_order is not None:
            if event in ("payment.captured", "order.paid") and fc_order.status != "cancelled":
                fc_order.payment_status = "paid"
                fc_order.payment_method = "razorpay"
                if rzp_payment_id:
                    fc_order.razorpay_payment_id = rzp_payment_id
                for sub in fc_order.sub_orders:
                    if sub.status != "cancelled":
                        sub.payment_status = "paid"
                        sub.payment_method = "razorpay"
                        sub.payment_mode = "online"
                        if rzp_payment_id:
                            sub.razorpay_payment_id = rzp_payment_id
                db.session.commit()
                return {
                    "processed": True,
                    "event": event,
                    "target": "food_court_order",
                    "fc_order_id": fc_order.fc_order_id,
                }
            if (
                event == "payment.failed"
                and fc_order.status != "cancelled"
                and fc_order.payment_status != "paid"
            ):
                fc_order.payment_status = "failed"
                for sub in fc_order.sub_orders:
                    if sub.status != "cancelled":
                        sub.payment_status = "failed"
                db.session.commit()
                return {
                    "processed": True,
                    "event": event,
                    "target": "food_court_order",
                    "fc_order_id": fc_order.fc_order_id,
                }
            return {"processed": False, "event": event}

        order = Order.query.filter_by(razorpay_order_id=rzp_order_id).first()
        if order is not None:
            if event in ("payment.captured", "order.paid") and order.status != "cancelled":
                order.payment_status = "paid"
                order.payment_method = "razorpay"
                order.payment_mode = "online"
                if rzp_payment_id:
                    order.razorpay_payment_id = rzp_payment_id
                db.session.commit()
                return {
                    "processed": True,
                    "event": event,
                    "target": "order",
                    "order_id": order.order_id,
                }
            if (
                event == "payment.failed"
                and order.status != "cancelled"
                and order.payment_status != "paid"
            ):
                order.payment_status = "failed"
                db.session.commit()
                return {
                    "processed": True,
                    "event": event,
                    "target": "order",
                    "order_id": order.order_id,
                }

        return {"processed": False, "event": event}
