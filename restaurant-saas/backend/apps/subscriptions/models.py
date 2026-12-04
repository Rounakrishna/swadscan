from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.models import TenantScopedModel, TimeStampedModel, UUIDModel


class SubscriptionPlan(UUIDModel, TimeStampedModel):
    code = models.SlugField(max_length=50, unique=True)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")
    monthly_price = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    yearly_price = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    trial_days = models.PositiveIntegerField(
        default=0,
        help_text="If > 0, this plan operates as a fixed-length trial expiring after this many days.",
    )
    max_tables = models.PositiveIntegerField(default=10)
    max_menu_items = models.PositiveIntegerField(default=50)
    max_staff = models.PositiveIntegerField(default=5)
    weekly_scan_limit = models.PositiveIntegerField(default=500)
    customer_data_enabled = models.BooleanField(default=False)
    whatsapp_notifications_enabled = models.BooleanField(default=True)
    kds_enabled = models.BooleanField(default=True)
    analytics_enabled = models.BooleanField(default=True)
    is_recommended = models.BooleanField(default=False)
    is_custom = models.BooleanField(default=False)
    badge_text = models.CharField(max_length=40, blank=True, default="")
    features = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "monthly_price"]
        constraints = [
            models.CheckConstraint(
                condition=Q(monthly_price__gte=0) & Q(yearly_price__gte=0),
                name="plan_prices_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(max_tables__gte=1) & Q(max_menu_items__gte=1) & Q(max_staff__gte=1),
                name="plan_limits_positive",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class SubscriptionStatus(models.TextChoices):
    TRIALING = "TRIALING", "Trialing"
    ACTIVE = "ACTIVE", "Active"
    EXPIRED = "EXPIRED", "Expired"
    PAST_DUE = "PAST_DUE", "Past Due"
    CANCELLED = "CANCELLED", "Cancelled"


class BillingCycle(models.TextChoices):
    TRIAL = "TRIAL", "7-Day Trial"
    MONTHLY = "MONTHLY", "Monthly"
    YEARLY = "YEARLY", "Yearly"


class RestaurantSubscription(TenantScopedModel):
    plan = models.ForeignKey(
        SubscriptionPlan,
        on_delete=models.PROTECT,
        related_name="restaurant_subscriptions",
    )
    status = models.CharField(
        max_length=20,
        choices=SubscriptionStatus.choices,
        default=SubscriptionStatus.ACTIVE,
        db_index=True,
    )
    billing_cycle = models.CharField(
        max_length=16,
        choices=BillingCycle.choices,
        default=BillingCycle.MONTHLY,
    )
    current_period_start = models.DateTimeField(default=timezone.now)
    current_period_end = models.DateTimeField()
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    cancel_at_period_end = models.BooleanField(default=False)
    external_customer_id = models.CharField(max_length=120, blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["restaurant"],
                name="uniq_subscription_per_restaurant",
            )
        ]

    def __str__(self) -> str:
        return f"{self.restaurant.slug}: {self.plan.code} ({self.status})"


class SubscriptionInvoice(TenantScopedModel):
    subscription = models.ForeignKey(
        RestaurantSubscription,
        on_delete=models.CASCADE,
        related_name="invoices",
    )
    invoice_number = models.CharField(max_length=64, unique=True)
    plan_name_snapshot = models.CharField(max_length=100)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=8, default="USD")
    status = models.CharField(
        max_length=20,
        choices=[("PAID", "Paid"), ("PENDING", "Pending"), ("VOID", "Void")],
        default="PAID",
    )
    billing_period_start = models.DateTimeField()
    billing_period_end = models.DateTimeField()

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gte=0),
                name="invoice_amount_non_negative",
            )
        ]

    def clean(self):
        if self.subscription_id and self.subscription.restaurant_id != self.restaurant_id:
            raise ValidationError("Subscription invoice restaurant must match subscription restaurant.")

    def __str__(self) -> str:
        return f"{self.invoice_number} ({self.amount} {self.currency})"
