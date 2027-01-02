from flask import Blueprint, request

from app.services.payment_service import PaymentService

webhooks_bp = Blueprint("webhooks", __name__)


@webhooks_bp.post("/api/customer/payments/razorpay/webhook/<int:cafe_id>")
def razorpay_cafe_webhook_api(cafe_id: int):
    """Per-cafe Razorpay webhook mounted with /api prefix (in addition to /customer/...)."""
    result = PaymentService.handle_cafe_webhook(
        cafe_id,
        request.get_data(),
        request.headers.get("X-Razorpay-Signature"),
    )
    return {"status": "ok", **result}, 200


@webhooks_bp.post("/billing/razorpay/webhook")
@webhooks_bp.post("/api/billing/razorpay/webhook")
def razorpay_platform_billing_webhook():
    """Platform subscription billing webhook verified with platform RAZORPAY_WEBHOOK_SECRET."""
    result = PaymentService.handle_platform_webhook(
        request.get_data(),
        request.headers.get("X-Razorpay-Signature"),
    )
    return {"status": "ok", **result}, 200
