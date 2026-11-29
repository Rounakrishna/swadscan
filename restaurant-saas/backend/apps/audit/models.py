from django.conf import settings
from django.db import models

from apps.core.models import TenantManager, TimeStampedModel, UUIDModel


class AuditLog(UUIDModel, TimeStampedModel):
    restaurant = models.ForeignKey(
        "tenants.Restaurant",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_logs",
        db_index=True,
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_logs",
    )
    actor_email_snapshot = models.CharField(max_length=254, blank=True, default="")
    action = models.CharField(max_length=100, db_index=True)
    resource_type = models.CharField(max_length=64, db_index=True)
    resource_id = models.CharField(max_length=64, blank=True, default="")
    metadata = models.JSONField(default=dict)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    objects = TenantManager()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        tenant_part = self.restaurant.slug if self.restaurant else "platform"
        return f"[{tenant_part}] {self.action} ({self.resource_type})"
