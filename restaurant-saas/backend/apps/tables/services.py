from io import BytesIO
from urllib.parse import urlparse

import qrcode
from django.conf import settings
from qrcode.image.svg import SvgPathImage


def build_menu_qr_url(qr_token: str, request=None) -> str:
    configured = settings.PUBLIC_MENU_BASE_URL.rstrip("/")
    if request is not None and "localhost:5173" in configured:
        origin = request.headers.get("Origin") or ""
        if not origin:
            referer = request.headers.get("Referer") or ""
            if referer:
                parsed = urlparse(referer)
                if parsed.scheme and parsed.netloc:
                    origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin:
            return f"{origin.rstrip('/')}/m/{qr_token}"
    return f"{configured}/{qr_token}"


def generate_qr_svg(target_url: str) -> str:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=2,
    )
    qr.add_data(target_url)
    qr.make(fit=True)
    img = qr.make_image(image_factory=SvgPathImage)
    buffer = BytesIO()
    img.save(buffer)
    return buffer.getvalue().decode("utf-8")
