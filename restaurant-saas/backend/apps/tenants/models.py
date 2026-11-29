from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import TenantScopedModel, TimeStampedModel, UUIDModel


class Restaurant(UUIDModel, TimeStampedModel):
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, unique=True)
    description = models.TextField(blank=True, default="")
    cuisine_type = models.CharField(max_length=80, blank=True, default="")
    logo_url = models.URLField(max_length=500, blank=True, default="")
    cover_image_url = models.URLField(max_length=500, blank=True, default="")
    primary_color = models.CharField(max_length=16, default="#EA580C")
    currency = models.CharField(max_length=8, default="USD")
    currency_symbol = models.CharField(max_length=8, default="$")
    tax_rate_percent = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("5.00"))
    service_charge_percent = models.DecimalField(
        max_digits=5, decimal_places=2, default=Decimal("0.00")
    )
    phone = models.CharField(max_length=32, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    address = models.TextField(blank=True, default="")
    timezone = models.CharField(max_length=64, default="UTC")
    whatsapp_enabled = models.BooleanField(default=True)
    whatsapp_notify_phone = models.CharField(
        max_length=32,
        blank=True,
        default="",
        help_text="E.164 recipient phone number for new order alerts.",
    )
    is_active = models.BooleanField(default=True, db_index=True)
    accepting_orders = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(tax_rate_percent__gte=0) & Q(tax_rate_percent__lte=100),
                name="restaurant_tax_rate_range",
            ),
            models.CheckConstraint(
                condition=Q(service_charge_percent__gte=0) & Q(service_charge_percent__lte=100),
                name="restaurant_service_charge_range",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.slug})"


class StaffRole(models.TextChoices):
    OWNER = "OWNER", "Owner"
    MANAGER = "MANAGER", "Manager"
    KITCHEN = "KITCHEN", "Kitchen Staff"
    WAITER = "WAITER", "Waiter"


class StaffMembership(TenantScopedModel):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="staff_memberships",
    )
    role = models.CharField(max_length=20, choices=StaffRole.choices, default=StaffRole.WAITER)
    is_active = models.BooleanField(default=True, db_index=True)
    is_default = models.BooleanField(default=False)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="invited_staff_memberships",
    )

    class Meta:
        ordering = ["restaurant__name", "user__email"]
        constraints = [
            models.UniqueConstraint(
                fields=["restaurant", "user"],
                name="uniq_staff_membership_per_restaurant",
            )
        ]

    def __str__(self) -> str:
        return f"{self.user.email} -> {self.restaurant.slug} ({self.role})"
