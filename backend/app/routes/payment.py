from flask import Blueprint

from app.models.food_court import FoodCourtOrder
from app.models.order import Order
from app.services.food_court_service import verify_food_court_payment
from app.services.payment_service import PaymentService
from app.utils.error_handlers import BadRequestError, NotFoundError
from app.utils.helpers import get_json_body

payment_bp = Blueprint("payment", __name__, url_prefix="/api")


@payment_bp.post("/create-order")
def create_razorpay_order_api():
    """Create a Razorpay order via POST /api/create-order (amount in paise, >= 100)."""
    payload = get_json_body()
    raw_amount = payload.get("amount")
    if raw_amount is None or isinstance(raw_amount, bool):
        raise BadRequestError("amount (in paise) is required")

    if isinstance(raw_amount, float):
        if not raw_amount.is_integer():
            raise BadRequestError("amount must be a whole integer in paise")
        amount_paise = int(raw_amount)
    elif isinstance(raw_amount, int):
        amount_paise = raw_amount
    elif isinstance(raw_amount, str) and raw_amount.strip().lstrip("-").isdigit():
        amount_paise = int(raw_amount.strip())
    else:
        raise BadRequestError("amount must be an integer in paise")

    if amount_paise < 100:
        raise BadRequestError("amount must be at least 100 paise")

    raw_currency = payload.get("currency")
    if raw_currency is not None and not isinstance(raw_currency, str):
        raise BadRequestError("currency must be a string")
    currency = (raw_currency or "INR").strip().upper()

    raw_receipt = payload.get("receipt")
    if raw_receipt is not None and not isinstance(raw_receipt, str):
        raise BadRequestError("receipt must be a string")

    notes = payload.get("notes")
    if notes is not None and not isinstance(notes, dict):
        raise BadRequestError("notes must be an object")

    order_data = PaymentService.create_direct_order(
        amount_paise=amount_paise,
        currency=currency,
        receipt=raw_receipt.strip() if isinstance(raw_receipt, str) and raw_receipt.strip() else None,
        notes={str(k): str(v) for k, v in notes.items()} if notes else None,
    )
    return order_data, 201


@payment_bp.post("/verify-payment")
def verify_razorpay_payment_api():
    """Verify Razorpay Checkout signature via POST /api/verify-payment."""
    payload = get_json_body()
    razorpay_order_id = payload.get("razorpay_order_id")
    razorpay_payment_id = payload.get("razorpay_payment_id")
    razorpay_signature = payload.get("razorpay_signature")

    missing = [
        name
        for name, val in (
            ("razorpay_order_id", razorpay_order_id),
            ("razorpay_payment_id", razorpay_payment_id),
            ("razorpay_signature", razorpay_signature),
        )
        if not isinstance(val, str) or not val.strip()
    ]
    if missing:
        raise BadRequestError(f"Missing required field(s): {', '.join(missing)}")

    rzp_order_id = razorpay_order_id.strip()
    rzp_payment_id = razorpay_payment_id.strip()
    rzp_signature = razorpay_signature.strip()

    db_order_id = payload.get("order_id")
    db_fc_order_id = payload.get("fc_order_id")

    if db_order_id is not None:
        if isinstance(db_order_id, bool) or not isinstance(db_order_id, int):
            raise BadRequestError("order_id must be an integer")
        order = Order.query.filter_by(order_id=db_order_id).first()
        if order is None:
            raise NotFoundError("Order not found")
        updated_order = PaymentService.verify_payment(
            order=order,
            razorpay_order_id=rzp_order_id,
            razorpay_payment_id=rzp_payment_id,
            razorpay_signature=rzp_signature,
        )
        return {
            "success": True,
            "verified": True,
            "order_id": rzp_order_id,
            "payment_id": rzp_payment_id,
            "order": updated_order.to_dict(include_items=True, include_pickup_code=True),
        }, 200

    if db_fc_order_id is not None:
        if isinstance(db_fc_order_id, bool) or not isinstance(db_fc_order_id, int):
            raise BadRequestError("fc_order_id must be an integer")
        fc_order = FoodCourtOrder.query.filter_by(fc_order_id=db_fc_order_id).first()
        if fc_order is None:
            raise NotFoundError("Food court order not found")
        updated_fc = verify_food_court_payment(
            fc_order,
            razorpay_order_id=rzp_order_id,
            razorpay_payment_id=rzp_payment_id,
            razorpay_signature=rzp_signature,
        )
        return {
            "success": True,
            "verified": True,
            "order_id": rzp_order_id,
            "payment_id": rzp_payment_id,
            "food_court_order": updated_fc.to_dict(include_sub_orders=True, include_pickup_code=True),
        }, 200

    result = PaymentService.verify_direct_signature(
        razorpay_order_id=rzp_order_id,
        razorpay_payment_id=rzp_payment_id,
        razorpay_signature=rzp_signature,
    )
    return result, 200
