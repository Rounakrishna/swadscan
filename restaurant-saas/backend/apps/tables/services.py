from io import BytesIO

import qrcode
from django.conf import settings
from qrcode.image.svg import SvgPathImage


def build_menu_qr_url(qr_token: str) -> str:
    base = settings.PUBLIC_MENU_BASE_URL.rstrip("/")
    return f"{base}/{qr_token}"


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
