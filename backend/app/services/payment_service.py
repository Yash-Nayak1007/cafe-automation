import hashlib
import hmac
import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import razorpay
import requests
from cryptography.fernet import Fernet, InvalidToken
from dotenv import dotenv_values
from flask import current_app, has_request_context, request
from razorpay.errors import SignatureVerificationError

from app.config import _parse_bool
from app.extensions import db
from app.models.cafe import Cafe
from app.models.order import Order
from app.models.payment_gateway import CafePaymentGateway
from app.models.platform import Invoice
from app.utils.error_handlers import APIError, BadRequestError, ConflictError, NotFoundError


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PaymentService:
    """Razorpay payment gateway service (per-cafe customer orders + platform subscription billing)."""

    RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders"
    _PLACEHOLDER_VALUES = {
        "rzp_test_your_key_id",
        "your_razorpay_test_secret",
        "rzp_test_demo_key_id",
        "rzp_test_demo_key_secret",
    }

    @classmethod
    def _sync_dev_env_config(cls) -> None:
        """Refresh Razorpay & encryption settings from .env in development."""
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
        if "PAYMENT_ENCRYPTION_KEY" in env_vals and env_vals["PAYMENT_ENCRYPTION_KEY"] is not None:
            current_app.config["PAYMENT_ENCRYPTION_KEY"] = env_vals["PAYMENT_ENCRYPTION_KEY"]

    # ------------------------------------------------------------------
    # Encryption helpers (Fernet via PAYMENT_ENCRYPTION_KEY)
    # ------------------------------------------------------------------
    @classmethod
    def _get_fernet(cls) -> Fernet:
        cls._sync_dev_env_config()
        raw_key = (current_app.config.get("PAYMENT_ENCRYPTION_KEY") or "").strip()
        if not raw_key:
            raise APIError(
                "PAYMENT_ENCRYPTION_KEY is not configured on the server",
                status_code=503,
            )
        try:
            return Fernet(raw_key.encode("utf-8"))
        except (ValueError, TypeError) as exc:
            raise APIError(
                "PAYMENT_ENCRYPTION_KEY is invalid; expected a Fernet base64 key",
                status_code=503,
            ) from exc

    @classmethod
    def encrypt_secret(cls, plaintext: str) -> str:
        fernet = cls._get_fernet()
        return fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    @classmethod
    def decrypt_secret(cls, ciphertext: str) -> str:
        fernet = cls._get_fernet()
        try:
            return fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise APIError(
                "Unable to decrypt stored payment credentials. Check PAYMENT_ENCRYPTION_KEY.",
                status_code=500,
            ) from exc

    # ------------------------------------------------------------------
    # Per-cafe gateway configuration (owner-only management)
    # ------------------------------------------------------------------
    @classmethod
    def build_cafe_webhook_url(cls, cafe_id: int) -> str:
        path = f"/api/customer/payments/razorpay/webhook/{cafe_id}"
        frontend_url = (current_app.config.get("FRONTEND_URL") or "").strip().rstrip("/")
        if frontend_url and not frontend_url.startswith(
            ("http://localhost", "http://127.0.0.1")
        ):
            return f"{frontend_url}{path}"
        if has_request_context():
            return f"{request.url_root.rstrip('/')}{path}"
        return f"{frontend_url or 'http://localhost:5000'}{path}"

    @classmethod
    def get_owner_cafe_gateway(cls, cafe_id: int) -> dict:
        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        webhook_url = cls.build_cafe_webhook_url(cafe_id)
        if gateway is None:
            return {
                "gateway_id": None,
                "cafe_id": cafe_id,
                "provider": "razorpay",
                "key_id_masked": None,
                "is_enabled": False,
                "is_verified": False,
                "configured": False,
                "environment": "unconfigured",
                "webhook_configured": False,
                "verified_at": None,
                "webhook_url": webhook_url,
            }
        return gateway.to_dict(webhook_url=webhook_url)

    @classmethod
    def save_cafe_gateway(
        cls,
        cafe_id: int,
        *,
        key_id: str,
        key_secret: str | None = None,
        webhook_secret: str | None = None,
        is_enabled: bool = True,
    ) -> CafePaymentGateway:
        clean_key_id = (key_id or "").strip()
        if not clean_key_id.startswith(("rzp_test_", "rzp_live_")):
            raise BadRequestError(
                "Razorpay Key ID must start with 'rzp_test_' or 'rzp_live_'"
            )
        if clean_key_id in cls._PLACEHOLDER_VALUES:
            raise BadRequestError("Please enter a real Razorpay Key ID, not a placeholder")

        clean_secret = key_secret.strip() if isinstance(key_secret, str) else None
        if clean_secret and clean_secret in cls._PLACEHOLDER_VALUES:
            raise BadRequestError("Please enter a real Razorpay Key Secret, not a placeholder")

        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        if gateway is None:
            if not clean_secret:
                raise BadRequestError("key_secret is required when adding a payment gateway")
            gateway = CafePaymentGateway(
                cafe_id=cafe_id,
                key_id=clean_key_id,
                key_secret_encrypted=cls.encrypt_secret(clean_secret),
                webhook_secret_encrypted=(
                    cls.encrypt_secret(webhook_secret.strip())
                    if isinstance(webhook_secret, str) and webhook_secret.strip()
                    else None
                ),
                is_enabled=bool(is_enabled),
                verified_at=None,
            )
            db.session.add(gateway)
        else:
            credentials_changed = gateway.key_id != clean_key_id
            gateway.key_id = clean_key_id
            if clean_secret:
                gateway.key_secret_encrypted = cls.encrypt_secret(clean_secret)
                credentials_changed = True
            if webhook_secret is not None:
                cleaned_wh = webhook_secret.strip()
                gateway.webhook_secret_encrypted = (
                    cls.encrypt_secret(cleaned_wh) if cleaned_wh else None
                )
            gateway.is_enabled = bool(is_enabled)
            if credentials_changed:
                gateway.verified_at = None

        db.session.commit()
        return gateway

    @classmethod
    def test_cafe_gateway(cls, cafe_id: int) -> CafePaymentGateway:
        cls._sync_dev_env_config()
        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        if gateway is None:
            raise NotFoundError("Save your Razorpay Key ID and Key Secret before testing")

        key_id = (gateway.key_id or "").strip()
        key_secret = cls.decrypt_secret(gateway.key_secret_encrypted).strip()
        if not key_id or not key_secret:
            raise BadRequestError("Razorpay Key ID and Key Secret cannot be empty")
        if key_id in cls._PLACEHOLDER_VALUES or key_secret in cls._PLACEHOLDER_VALUES:
            raise BadRequestError("Placeholder Razorpay credentials cannot be verified")

        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        if mock_mode:
            if not key_id.startswith(("rzp_test_", "rzp_live_")) or len(key_secret) < 6:
                gateway.verified_at = None
                db.session.commit()
                raise BadRequestError("Invalid Razorpay test credentials format")
        else:
            try:
                response = requests.get(
                    f"{cls.RAZORPAY_ORDERS_URL}?count=1",
                    auth=(key_id, key_secret),
                    timeout=15,
                )
            except requests.RequestException as exc:
                raise APIError(
                    f"Unable to reach Razorpay for verification: {exc}", status_code=502
                ) from exc

            if response.status_code == 401:
                gateway.verified_at = None
                db.session.commit()
                raise BadRequestError(
                    "Razorpay rejected these credentials (401 Unauthorized). Check Key ID and Key Secret."
                )
            if response.status_code not in (200, 201):
                gateway.verified_at = None
                db.session.commit()
                raise APIError(
                    f"Razorpay verification failed ({response.status_code})",
                    status_code=502,
                )

        gateway.verified_at = utcnow()
        gateway.is_enabled = True
        db.session.commit()
        return gateway

    @classmethod
    def disable_cafe_gateway(cls, cafe_id: int) -> CafePaymentGateway:
        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        if gateway is None:
            raise NotFoundError("No payment gateway configured for this cafe")
        gateway.is_enabled = False
        db.session.commit()
        return gateway

    @classmethod
    def get_cafe_gateway_status(cls, cafe_id: int) -> dict:
        cls._sync_dev_env_config()
        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        if gateway is None or not gateway.is_ready():
            return {
                "provider": "razorpay",
                "cafe_id": cafe_id,
                "configured": False,
                "is_enabled": bool(gateway.is_enabled) if gateway else False,
                "is_verified": bool(gateway and gateway.verified_at is not None),
                "mock_mode": mock_mode,
                "live_checkout_ready": False,
                "environment": "unconfigured",
                "webhook_configured": bool(gateway and gateway.webhook_secret_encrypted),
            }
        return {
            "provider": "razorpay",
            "cafe_id": cafe_id,
            "configured": True,
            "is_enabled": True,
            "is_verified": True,
            "mock_mode": mock_mode,
            "live_checkout_ready": not mock_mode,
            "environment": gateway.environment(),
            "webhook_configured": bool(gateway.webhook_secret_encrypted),
        }

    @classmethod
    def _get_cafe_credentials(cls, cafe_id: int) -> tuple[str, str, bool]:
        """Load per-cafe Razorpay credentials strictly from cafe_payment_gateways. NEVER fall back to platform keys."""
        cls._sync_dev_env_config()
        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        if gateway is None or not gateway.is_enabled or gateway.verified_at is None:
            raise BadRequestError(
                "Online payment is not enabled or verified for this cafe. Please use Pay at Counter."
            )
        key_id = (gateway.key_id or "").strip()
        key_secret = cls.decrypt_secret(gateway.key_secret_encrypted).strip()
        if not key_id or not key_secret:
            raise BadRequestError(
                "Cafe Razorpay credentials are incomplete. Please use Pay at Counter."
            )
        if not mock_mode and (
            key_id in cls._PLACEHOLDER_VALUES or key_secret in cls._PLACEHOLDER_VALUES
        ):
            raise BadRequestError("Cafe Razorpay credentials cannot be placeholder values")
        return key_id, key_secret, mock_mode

    # ------------------------------------------------------------------
    # Platform credentials (ONLY for platform subscription billing!)
    # ------------------------------------------------------------------
    @classmethod
    def get_platform_gateway_status(cls) -> dict:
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
    def _get_platform_credentials(cls) -> tuple[str, str, bool]:
        cls._sync_dev_env_config()
        key_id = (current_app.config.get("RAZORPAY_KEY_ID") or "").strip()
        key_secret = (current_app.config.get("RAZORPAY_KEY_SECRET") or "").strip()
        mock_mode = bool(current_app.config.get("RAZORPAY_MOCK_MODE", False))
        if not key_id or not key_secret:
            raise APIError(
                "Platform Razorpay credentials are not configured", status_code=503
            )
        if not mock_mode and (
            key_id in cls._PLACEHOLDER_VALUES or key_secret in cls._PLACEHOLDER_VALUES
        ):
            raise APIError(
                "Platform Razorpay credentials are still set to example placeholders",
                status_code=503,
            )
        return key_id, key_secret, mock_mode

    # ------------------------------------------------------------------
    # Shared Razorpay Orders API v1 & HMAC helpers
    # ------------------------------------------------------------------
    @classmethod
    def _create_remote_or_mock_order(
        cls,
        *,
        key_id: str,
        key_secret: str,
        mock_mode: bool,
        amount_decimal: Decimal | float | int | str | None = None,
        amount_paise: int | None = None,
        currency: str = "INR",
        receipt: str = "",
        notes: dict[str, str] | None = None,
        mock_order_id: str = "",
        auth_error_status: int = 502,
        api_error_status: int = 502,
    ) -> tuple[str, str, int, str, dict]:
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
                        "Razorpay authentication failed. Check Razorpay Key ID and Key Secret.",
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

    # ------------------------------------------------------------------
    # Per-Cafe Customer Order Checkout & Webhook
    # ------------------------------------------------------------------
    @classmethod
    def create_gateway_order(cls, cafe: Cafe, order: Order) -> dict:
        if order.cafe_id != cafe.cafe_id:
            raise NotFoundError("Order not found for this cafe")
        if order.status == "cancelled":
            raise ConflictError("Cannot initiate payment for a cancelled order")
        if order.payment_status == "paid":
            raise ConflictError("Order is already paid")
        if order.payment_status == "refunded":
            raise ConflictError("Cannot initiate payment for a refunded order")

        key_id, key_secret, mock_mode = cls._get_cafe_credentials(order.cafe_id)
        key_id, rzp_order_id, amount_subunits, currency, gateway_payload = (
            cls._create_remote_or_mock_order(
                key_id=key_id,
                key_secret=key_secret,
                mock_mode=mock_mode,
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
        if order.fc_order_id:
            from app.services.order_service import sync_food_court_order_payment_status

            sync_food_court_order_payment_status(order.fc_order_id)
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
    def verify_payment(
        cls,
        order: Order,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> Order:
        if order.status == "cancelled":
            raise ConflictError("Cannot verify payment for a cancelled order")
        if order.payment_status == "refunded":
            raise ConflictError("Order has already been refunded")

        _, key_secret, _ = cls._get_cafe_credentials(order.cafe_id)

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
            if order.fc_order_id:
                from app.services.order_service import sync_food_court_order_payment_status

                sync_food_court_order_payment_status(order.fc_order_id)
            db.session.commit()
            raise BadRequestError("Invalid Razorpay payment signature")

        order.razorpay_order_id = razorpay_order_id
        order.razorpay_payment_id = razorpay_payment_id
        order.payment_status = "paid"
        order.payment_method = "razorpay"
        order.payment_mode = "online"
        if order.fc_order_id:
            from app.services.order_service import sync_food_court_order_payment_status

            sync_food_court_order_payment_status(order.fc_order_id)
        db.session.commit()
        return order

    @classmethod
    def mark_payment_failed(
        cls, order: Order, *, razorpay_order_id: str | None = None
    ) -> Order:
        if order.status == "cancelled":
            raise ConflictError("Cannot update payment for a cancelled order")
        if order.payment_status in ("paid", "refunded"):
            return order
        if (
            razorpay_order_id
            and order.razorpay_order_id
            and order.razorpay_order_id != razorpay_order_id
        ):
            raise BadRequestError(
                "razorpay_order_id does not match the order's gateway order"
            )

        # Ensure this cafe has a gateway configured (never fall back to platform)
        cls._get_cafe_credentials(order.cafe_id)

        order.payment_status = "failed"
        if not order.payment_method:
            order.payment_method = "razorpay"
        if order.fc_order_id:
            from app.services.order_service import sync_food_court_order_payment_status

            sync_food_court_order_payment_status(order.fc_order_id)
        db.session.commit()
        return order

    @classmethod
    def handle_cafe_webhook(cls, cafe_id: int, raw_body: bytes, signature: str | None) -> dict:
        gateway = CafePaymentGateway.query.filter_by(cafe_id=cafe_id).first()
        if gateway is None or not gateway.is_enabled or gateway.verified_at is None:
            raise APIError(
                "Payment gateway is not configured or enabled for this cafe",
                status_code=503,
            )
        if not gateway.webhook_secret_encrypted:
            raise APIError(
                "Razorpay webhook secret is not configured for this cafe",
                status_code=503,
            )
        webhook_secret = cls.decrypt_secret(gateway.webhook_secret_encrypted).strip()
        if not webhook_secret:
            raise APIError(
                "Razorpay webhook secret is not configured for this cafe",
                status_code=503,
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
        refund_entity = (event_payload.get("refund") or {}).get("entity") or {}

        rzp_order_id = payment_entity.get("order_id") or order_entity.get("id")
        rzp_payment_id = payment_entity.get("id") or refund_entity.get("payment_id")

        order = None
        if rzp_order_id:
            order = Order.query.filter_by(
                cafe_id=cafe_id, razorpay_order_id=rzp_order_id
            ).first()
        elif rzp_payment_id:
            order = Order.query.filter_by(
                cafe_id=cafe_id, razorpay_payment_id=rzp_payment_id
            ).first()

        if order is None:
            return {"processed": False, "event": event, "cafe_id": cafe_id}

        if event in ("payment.captured", "order.paid"):
            if order.status != "cancelled" and order.payment_status != "refunded":
                already_paid = order.payment_status == "paid"
                if not already_paid:
                    order.payment_status = "paid"
                    order.payment_method = "razorpay"
                    order.payment_mode = "online"
                    if rzp_payment_id:
                        order.razorpay_payment_id = rzp_payment_id
                    if order.fc_order_id:
                        from app.services.order_service import sync_food_court_order_payment_status

                        sync_food_court_order_payment_status(order.fc_order_id)
                    db.session.commit()
                return {
                    "processed": True,
                    "already_processed": already_paid,
                    "event": event,
                    "target": "order",
                    "cafe_id": cafe_id,
                    "order_id": order.order_id,
                }
            return {"processed": False, "event": event, "cafe_id": cafe_id}

        if event == "payment.failed":
            if (
                order.status != "cancelled"
                and order.payment_status not in ("paid", "refunded")
            ):
                order.payment_status = "failed"
                if order.fc_order_id:
                    from app.services.order_service import sync_food_court_order_payment_status

                    sync_food_court_order_payment_status(order.fc_order_id)
                db.session.commit()
                return {
                    "processed": True,
                    "event": event,
                    "target": "order",
                    "cafe_id": cafe_id,
                    "order_id": order.order_id,
                }
            return {"processed": False, "event": event, "cafe_id": cafe_id}

        if event in ("payment.refunded", "refund.processed"):
            if order.payment_status == "paid":
                order.payment_status = "refunded"
                order.refunded_at = utcnow()
                if order.fc_order_id:
                    from app.services.order_service import sync_food_court_order_payment_status

                    sync_food_court_order_payment_status(order.fc_order_id)
                db.session.commit()
                return {
                    "processed": True,
                    "event": event,
                    "target": "order",
                    "cafe_id": cafe_id,
                    "order_id": order.order_id,
                }

        return {"processed": False, "event": event, "cafe_id": cafe_id}

    # ------------------------------------------------------------------
    # Platform Subscription Invoice Checkout & Webhook (.env platform keys)
    # ------------------------------------------------------------------
    @classmethod
    def create_subscription_invoice_order(cls, invoice: Invoice) -> dict:
        if invoice.status == "paid":
            raise ConflictError("Invoice is already paid")
        if invoice.status == "void":
            raise ConflictError("Cannot pay a void invoice")

        key_id, key_secret, mock_mode = cls._get_platform_credentials()
        key_id, rzp_order_id, amount_subunits, currency, gateway_payload = (
            cls._create_remote_or_mock_order(
                key_id=key_id,
                key_secret=key_secret,
                mock_mode=mock_mode,
                amount_decimal=invoice.total_amount,
                currency=invoice.currency or "INR",
                receipt=f"inv_{invoice.invoice_id}_{invoice.invoice_number}",
                notes={
                    "invoice_id": str(invoice.invoice_id),
                    "invoice_number": invoice.invoice_number,
                    "cafe_id": str(invoice.cafe_id),
                    "subscription_id": str(invoice.subscription_id or ""),
                },
                mock_order_id=f"order_sub_mock_{invoice.invoice_id}_{uuid.uuid4().hex[:8]}",
            )
        )

        invoice.razorpay_order_id = rzp_order_id
        if invoice.status == "failed":
            invoice.status = "pending"
        db.session.commit()

        return {
            "invoice_id": invoice.invoice_id,
            "invoice_number": invoice.invoice_number,
            "cafe_id": invoice.cafe_id,
            "razorpay_order_id": rzp_order_id,
            "razorpay_key_id": key_id,
            "amount": amount_subunits,
            "currency": currency,
            "gateway_order": gateway_payload,
        }

    @classmethod
    def verify_subscription_invoice_payment(
        cls,
        invoice: Invoice,
        *,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> tuple[Invoice, object]:
        if invoice.status == "void":
            raise ConflictError("Cannot verify payment for a void invoice")

        _, key_secret, _ = cls._get_platform_credentials()

        if not invoice.razorpay_order_id or invoice.razorpay_order_id != razorpay_order_id:
            raise BadRequestError(
                "razorpay_order_id does not match the invoice's gateway order"
            )

        if invoice.status == "paid":
            if invoice.razorpay_payment_id == razorpay_payment_id:
                from app.services.subscription_service import mark_invoice_paid

                return mark_invoice_paid(invoice, razorpay_payment_id=razorpay_payment_id)
            raise ConflictError("Invoice is already paid")

        if not cls.is_valid_signature(
            razorpay_order_id, razorpay_payment_id, razorpay_signature, key_secret
        ):
            invoice.status = "failed"
            if invoice.subscription:
                invoice.subscription.failed_payment_count = (
                    invoice.subscription.failed_payment_count or 0
                ) + 1
            db.session.commit()
            raise BadRequestError("Invalid Razorpay payment signature")

        from app.services.subscription_service import mark_invoice_paid

        return mark_invoice_paid(invoice, razorpay_payment_id=razorpay_payment_id)

    @classmethod
    def mark_subscription_invoice_failed(
        cls, invoice: Invoice, *, razorpay_order_id: str | None = None
    ) -> Invoice:
        if invoice.status in ("paid", "void"):
            return invoice
        if (
            razorpay_order_id
            and invoice.razorpay_order_id
            and invoice.razorpay_order_id != razorpay_order_id
        ):
            raise BadRequestError(
                "razorpay_order_id does not match the invoice's gateway order"
            )
        if invoice.status != "failed":
            invoice.status = "failed"
            if invoice.subscription:
                invoice.subscription.failed_payment_count = (
                    invoice.subscription.failed_payment_count or 0
                ) + 1
            db.session.commit()
        return invoice

    @classmethod
    def handle_platform_webhook(cls, raw_body: bytes, signature: str | None) -> dict:
        cls._sync_dev_env_config()
        webhook_secret = (current_app.config.get("RAZORPAY_WEBHOOK_SECRET") or "").strip()
        if not webhook_secret:
            raise APIError(
                "Platform Razorpay webhook secret is not configured", status_code=503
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

        invoice = Invoice.query.filter_by(razorpay_order_id=rzp_order_id).first()
        if invoice is None:
            return {"processed": False, "event": event}

        if event in ("payment.captured", "order.paid"):
            if invoice.status == "void":
                return {"processed": False, "event": event, "reason": "invoice_void"}
            already_applied = invoice.period_applied_at is not None
            from app.services.subscription_service import mark_invoice_paid

            updated_inv, _ = mark_invoice_paid(
                invoice, razorpay_payment_id=rzp_payment_id
            )
            return {
                "processed": True,
                "already_processed": already_applied,
                "event": event,
                "target": "invoice",
                "invoice_id": updated_inv.invoice_id,
                "subscription_id": updated_inv.subscription_id,
            }

        if event == "payment.failed":
            if invoice.status not in ("paid", "void"):
                cls.mark_subscription_invoice_failed(
                    invoice, razorpay_order_id=rzp_order_id
                )
                return {
                    "processed": True,
                    "event": event,
                    "target": "invoice",
                    "invoice_id": invoice.invoice_id,
                }

        return {"processed": False, "event": event}
