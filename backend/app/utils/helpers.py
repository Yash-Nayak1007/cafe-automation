import re
from datetime import time
from decimal import Decimal, ROUND_HALF_UP

from flask import request

from app.utils.error_handlers import BadRequestError


def quantize_money(value: Decimal | float | int | str) -> Decimal:
    """Round monetary amount to 2 decimal places using half-up rounding."""
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def get_json_body() -> dict:
    """Parse request JSON and ensure it is a JSON object."""
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        raise BadRequestError("Request body must be a valid JSON object")
    return data


def parse_pagination(default_limit: int = 20, max_limit: int = 100) -> tuple[int, int]:
    """Parse and validate limit & offset query parameters."""
    raw_limit = request.args.get("limit")
    raw_offset = request.args.get("offset")

    if raw_limit is None or raw_limit == "":
        limit = default_limit
    else:
        try:
            limit = int(raw_limit)
        except ValueError as exc:
            raise BadRequestError("Query parameter 'limit' must be an integer") from exc
        if limit < 1 or limit > max_limit:
            raise BadRequestError(
                f"Query parameter 'limit' must be between 1 and {max_limit}"
            )

    if raw_offset is None or raw_offset == "":
        offset = 0
    else:
        try:
            offset = int(raw_offset)
        except ValueError as exc:
            raise BadRequestError("Query parameter 'offset' must be an integer") from exc
        if offset < 0:
            raise BadRequestError("Query parameter 'offset' must be >= 0")

    return limit, offset


def parse_optional_bool(value: str | None, param_name: str) -> bool | None:
    """Parse an optional boolean query parameter."""
    if value is None or value == "":
        return None
    normalized = value.strip().lower()
    if normalized in {"true", "1", "yes"}:
        return True
    if normalized in {"false", "0", "no"}:
        return False
    raise BadRequestError(
        f"Query parameter '{param_name}' must be a boolean (true/false)"
    )


def parse_optional_int(value: str | None, param_name: str) -> int | None:
    """Parse an optional integer query parameter."""
    if value is None or value == "":
        return None
    try:
        return int(value)
    except ValueError as exc:
        raise BadRequestError(f"Query parameter '{param_name}' must be an integer") from exc


def parse_time_value(value: str | time | None) -> time | None:
    """Parse HH:MM or HH:MM:SS time strings into datetime.time."""
    if value is None or value == "":
        return None
    if isinstance(value, time):
        return value
    if not isinstance(value, str):
        raise ValueError("Invalid time value")
    cleaned = value.strip()
    parts = cleaned.split(":")
    if len(parts) == 2:
        hour, minute = int(parts[0]), int(parts[1])
        return time(hour=hour, minute=minute)
    if len(parts) == 3:
        hour, minute, second = int(parts[0]), int(parts[1]), int(parts[2])
        return time(hour=hour, minute=minute, second=second)
    raise ValueError("Time must be in HH:MM or HH:MM:SS format")


def slugify(text: str) -> str:
    """Convert text to URL-safe lowercase slug."""
    cleaned = re.sub(r"[^a-z0-9]+", "-", text.strip().lower()).strip("-")
    return cleaned or "cafe"


def generate_unique_slug(base_text: str, exists_fn) -> str:
    """Generate a unique slug using a caller-supplied existence predicate."""
    base = slugify(base_text)
    candidate = base
    counter = 1
    while exists_fn(candidate):
        candidate = f"{base}-{counter}"
        counter += 1
    return candidate
