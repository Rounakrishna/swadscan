import secrets
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from apps.core.models import TenantScopedModel


def generate_order_public_token() -> str:
    return secrets.token_urlsafe(24)


class OrderStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    CONFIRMED = "CONFIRMED", "Confirmed"
    PREPARING = "PREPARING", "Preparing"
    READY = "READY", "Ready"
    SERVED = "SERVED", "Served"
    CANCELLED = "CANCELLED", "Cancelled"


ORDER_STATUS_TRANSITIONS: dict[str, set[str]] = {
    OrderStatus.PENDING: {OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.CANCELLED},
    OrderStatus.CONFIRMED: {OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.CANCELLED},
    OrderStatus.PREPARING: {OrderStatus.READY, OrderStatus.CANCELLED},
    OrderStatus.READY: {OrderStatus.SERVED},
    OrderStatus.SERVED: set(),
    OrderStatus.CANCELLED: set(),
}


class Order(TenantScopedModel):
    table = models.ForeignKey(
        "tables.DiningTable",
        on_delete=models.PROTECT,
        related_name="orders",
    )
    order_number = models.CharField(max_length=32, db_index=True)
    public_token = models.CharField(
        max_length=64,
        unique=True,
        default=generate_order_public_token,
        db_index=True,
    )
    status = models.CharField(
        max_length=20,
        choices=OrderStatus.choices,
        default=OrderStatus.PENDING,
        db_index=True,
    )
    customer_name = models.CharField(max_length=120, blank=True, default="")
    customer_phone = models.CharField(max_length=32, blank=True, default="")
    special_instructions = models.TextField(blank=True, default="")
    currency_snapshot = models.CharField(max_length=8, default="USD")
    tax_rate_snapshot = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    service_charge_rate_snapshot = models.DecimalField(
        max_digits=5, decimal_places=2, default=Decimal("0.00")
    )
    subtotal_amount = models.DecimalField(max_digits=12, decimal_places=2)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2)
    service_charge_amount = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    preparing_at = models.DateTimeField(null=True, blank=True)
    ready_at = models.DateTimeField(null=True, blank=True)
    served_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=255, blank=True, default="")
    handled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="handled_orders",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(subtotal_amount__gte=0)
                    & Q(tax_amount__gte=0)
                    & Q(service_charge_amount__gte=0)
                    & Q(total_amount__gte=0)
                ),
                name="order_amounts_non_negative",
            ),
            models.UniqueConstraint(
                fields=["restaurant", "order_number"],
                name="uniq_order_number_per_restaurant",
            ),
        ]

    def clean(self):
        if self.table_id and self.table.restaurant_id != self.restaurant_id:
            raise ValidationError("Order table must belong to the same restaurant.")

    def can_transition_to(self, next_status: str) -> bool:
        return next_status in ORDER_STATUS_TRANSITIONS.get(self.status, set())

    def __str__(self) -> str:
        return f"{self.restaurant.slug} #{self.order_number} ({self.status})"


class OrderItem(TenantScopedModel):
    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name="items",
    )
    menu_item = models.ForeignKey(
        "menu.MenuItem",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="order_items",
    )
    item_name_snapshot = models.CharField(max_length=150)
    unit_price_snapshot = models.DecimalField(max_digits=12, decimal_places=2)
    addons_unit_total = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    quantity = models.PositiveIntegerField()
    line_total = models.DecimalField(max_digits=12, decimal_places=2)
    notes = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(unit_price_snapshot__gte=0)
                    & Q(addons_unit_total__gte=0)
                    & Q(quantity__gte=1)
                    & Q(line_total__gte=0)
                ),
                name="order_item_values_valid",
            )
        ]

    def clean(self):
        if self.order_id and self.order.restaurant_id != self.restaurant_id:
            raise ValidationError("Order item restaurant must match order restaurant.")
        if self.menu_item_id and self.menu_item.restaurant_id != self.restaurant_id:
            raise ValidationError("Order item menu item must belong to the same restaurant.")

    def __str__(self) -> str:
        return f"{self.quantity}x {self.item_name_snapshot}"


class OrderItemAddon(TenantScopedModel):
    order_item = models.ForeignKey(
        OrderItem,
        on_delete=models.CASCADE,
        related_name="addons",
    )
    addon_option = models.ForeignKey(
        "menu.AddonOption",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="order_item_addons",
    )
    group_name_snapshot = models.CharField(max_length=100)
    addon_name_snapshot = models.CharField(max_length=100)
    price_delta_snapshot = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(price_delta_snapshot__gte=0),
                name="order_item_addon_price_non_negative",
            )
        ]

    def clean(self):
        if self.order_item_id and self.order_item.restaurant_id != self.restaurant_id:
            raise ValidationError("Order item addon restaurant must match order item restaurant.")
        if self.addon_option_id and self.addon_option.restaurant_id != self.restaurant_id:
            raise ValidationError("Addon option must belong to the same restaurant.")

    def __str__(self) -> str:
        return f"{self.group_name_snapshot}: {self.addon_name_snapshot}"


class IdempotencyRecord(TenantScopedModel):
    key = models.CharField(max_length=128)
    request_hash = models.CharField(max_length=64)
    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name="idempotency_records",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["restaurant", "key"],
                name="uniq_idempotency_key_per_restaurant",
            )
        ]

    def __str__(self) -> str:
        return f"{self.restaurant.slug}: {self.key}"
