from io import BytesIO

import qrcode


def build_stall_qr_url(frontend_base_url: str, cafe_id: int) -> str:
    base = (frontend_base_url or "http://localhost:5173").rstrip("/")
    return f"{base}/s/{cafe_id}"


def build_cafe_qr_url(frontend_base_url: str, cafe_id: int, table_no: str | None = None) -> str:
    base = (frontend_base_url or "http://localhost:5173").rstrip("/")
    if table_no:
        return f"{base}/c/{cafe_id}/menu?table={table_no}"
    return f"{base}/c/{cafe_id}/menu"


def generate_qr_png_bytes(url: str) -> bytes:
    """Render a crisp QR PNG image buffer for the given URL."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=3,
    )
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#27160c", back_color="#ffffff")
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()
