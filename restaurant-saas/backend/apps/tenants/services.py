from __future__ import annotations

from pathlib import Path

from django.core.files.storage import default_storage
from django.db import transaction
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

from .models import Restaurant

MAX_LOGO_BYTES = 2 * 1024 * 1024
MAX_BANNER_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = {"PNG": ".png", "JPEG": ".jpg", "WEBP": ".webp"}
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_CONTENT_TYPES = {"image/png", "image/jpeg", "image/jpg", "image/webp"}


def validate_branding_image(uploaded_file, *, kind: str, max_bytes: int) -> str:
    """Validate uploaded logo/banner format, integrity, and byte size."""
    label = "Logo" if kind == "logo" else "Banner"
    max_mb = max_bytes // (1024 * 1024)

    if uploaded_file is None or getattr(uploaded_file, "size", 0) <= 0:
        raise ValidationError({kind: f"{label} image file cannot be empty."})

    if uploaded_file.size > max_bytes:
        raise ValidationError({kind: f"{label} image must be {max_mb} MB or smaller."})

    content_type = (getattr(uploaded_file, "content_type", "") or "").lower().strip()
    ext = Path(getattr(uploaded_file, "name", "") or "").suffix.lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise ValidationError({kind: f"{label} must be a PNG, JPG, JPEG, or WebP image."})
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise ValidationError({kind: f"{label} file extension must be .png, .jpg, .jpeg, or .webp."})

    try:
        uploaded_file.seek(0)
        with Image.open(uploaded_file) as img:
            img_format = (img.format or "").upper()
            img.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValidationError(
            {kind: f"{label} is not a valid PNG, JPG, JPEG, or WebP image file."}
        ) from exc
    finally:
        uploaded_file.seek(0)

    if img_format not in ALLOWED_IMAGE_FORMATS:
        raise ValidationError({kind: f"{label} must be PNG, JPG, JPEG, or WebP format."})

    return ALLOWED_IMAGE_FORMATS[img_format]


def _delete_storage_file(file_name: str) -> None:
    if file_name and default_storage.exists(file_name):
        default_storage.delete(file_name)


@transaction.atomic
def update_restaurant_branding(
    restaurant: Restaurant,
    *,
    logo_file=None,
    banner_file=None,
    clear_logo: bool = False,
    clear_banner: bool = False,
) -> list[str]:
    """Validate, store, and persist restaurant logo and banner assets."""
    logo_ext = (
        validate_branding_image(logo_file, kind="logo", max_bytes=MAX_LOGO_BYTES)
        if logo_file is not None
        else None
    )
    banner_ext = (
        validate_branding_image(banner_file, kind="banner", max_bytes=MAX_BANNER_BYTES)
        if banner_file is not None
        else None
    )

    changed_fields: list[str] = []
    old_files_to_remove: list[str] = []
    update_fields: list[str] = ["updated_at"]

    if logo_file is not None and logo_ext:
        old_name = restaurant.logo_image.name if restaurant.logo_image else ""
        restaurant.logo_image.save(f"logo{logo_ext}", logo_file, save=False)
        restaurant.logo_url = ""
        update_fields.extend(["logo_image", "logo_url"])
        changed_fields.append("logo")
        if old_name and old_name != restaurant.logo_image.name:
            old_files_to_remove.append(old_name)
    elif clear_logo:
        old_name = restaurant.logo_image.name if restaurant.logo_image else ""
        restaurant.logo_image = None
        restaurant.logo_url = ""
        update_fields.extend(["logo_image", "logo_url"])
        changed_fields.append("logo_removed")
        if old_name:
            old_files_to_remove.append(old_name)

    if banner_file is not None and banner_ext:
        old_name = restaurant.cover_image.name if restaurant.cover_image else ""
        restaurant.cover_image.save(f"banner{banner_ext}", banner_file, save=False)
        restaurant.cover_image_url = ""
        update_fields.extend(["cover_image", "cover_image_url"])
        changed_fields.append("banner")
        if old_name and old_name != restaurant.cover_image.name:
            old_files_to_remove.append(old_name)
    elif clear_banner:
        old_name = restaurant.cover_image.name if restaurant.cover_image else ""
        restaurant.cover_image = None
        restaurant.cover_image_url = ""
        update_fields.extend(["cover_image", "cover_image_url"])
        changed_fields.append("banner_removed")
        if old_name:
            old_files_to_remove.append(old_name)

    if changed_fields:
        restaurant.save(update_fields=list(dict.fromkeys(update_fields)))
        for stale_name in old_files_to_remove:
            _delete_storage_file(stale_name)

    return changed_fields
