import secrets

from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.models import TenantScopedModel


def generate_qr_token() -> str:
    return secrets.token_urlsafe(24)


class DiningTable(TenantScopedModel):
    table_number = models.CharField(max_length=32)
    section = models.CharField(max_length=64, blank=True, default="Main Hall")
    capacity = models.PositiveSmallIntegerField(default=4)
    qr_token = models.CharField(
        max_length=64,
        unique=True,
        default=generate_qr_token,
        db_index=True,
    )
    qr_rotated_at = models.DateTimeField(default=timezone.now)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["table_number"]
        constraints = [
            models.CheckConstraint(
                condition=Q(capacity__gte=1),
                name="dining_table_capacity_positive",
            ),
            models.UniqueConstraint(
                fields=["restaurant", "table_number"],
                name="uniq_table_number_per_restaurant",
            ),
        ]

    def rotate_qr_token(self) -> str:
        self.qr_token = generate_qr_token()
        self.qr_rotated_at = timezone.now()
        self.save(update_fields=["qr_token", "qr_rotated_at", "updated_at"])
        return self.qr_token

    def __str__(self) -> str:
        return f"{self.restaurant.slug} - {self.table_number}"
