from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q

from apps.core.models import TenantScopedModel


class DietaryType(models.TextChoices):
    VEG = "VEG", "Vegetarian"
    NON_VEG = "NON_VEG", "Non-Vegetarian"
    VEGAN = "VEGAN", "Vegan"


class Category(TenantScopedModel):
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "Categories"
        constraints = [
            models.UniqueConstraint(
                fields=["restaurant", "name"],
                name="uniq_category_name_per_restaurant",
            )
        ]

    def __str__(self) -> str:
        return f"{self.restaurant.slug}: {self.name}"


class MenuItem(TenantScopedModel):
    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name="items",
    )
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True, default="")
    price = models.DecimalField(max_digits=12, decimal_places=2)
    image_url = models.URLField(max_length=500, blank=True, default="")
    dietary_type = models.CharField(
        max_length=20,
        choices=DietaryType.choices,
        default=DietaryType.VEG,
    )
    is_gluten_free = models.BooleanField(default=False)
    is_spicy = models.BooleanField(default=False)
    prep_time_minutes = models.PositiveSmallIntegerField(default=15)
    is_available = models.BooleanField(default=True, db_index=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["category__sort_order", "sort_order", "name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(price__gte=0),
                name="menu_item_price_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(prep_time_minutes__gte=1),
                name="menu_item_prep_time_positive",
            ),
            models.UniqueConstraint(
                fields=["restaurant", "category", "name"],
                name="uniq_menu_item_per_category_restaurant",
            ),
        ]

    def clean(self):
        if self.category_id and self.category.restaurant_id != self.restaurant_id:
            raise ValidationError("Menu item category must belong to the same restaurant.")

    def __str__(self) -> str:
        return f"{self.name} ({self.price})"


class SelectionType(models.TextChoices):
    SINGLE = "SINGLE", "Single Choice"
    MULTI = "MULTI", "Multiple Choice"


class AddonGroup(TenantScopedModel):
    menu_item = models.ForeignKey(
        MenuItem,
        on_delete=models.CASCADE,
        related_name="addon_groups",
    )
    name = models.CharField(max_length=100)
    selection_type = models.CharField(
        max_length=16,
        choices=SelectionType.choices,
        default=SelectionType.SINGLE,
    )
    is_required = models.BooleanField(default=False)
    min_select = models.PositiveSmallIntegerField(default=0)
    max_select = models.PositiveSmallIntegerField(default=1)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(max_select__gte=1) & Q(min_select__lte=F("max_select")),
                name="addon_group_select_bounds",
            )
        ]

    def clean(self):
        if self.menu_item_id and self.menu_item.restaurant_id != self.restaurant_id:
            raise ValidationError("Addon group menu item must belong to the same restaurant.")
        if self.is_required and self.min_select < 1:
            raise ValidationError("Required addon groups must have min_select >= 1.")
        if self.selection_type == SelectionType.SINGLE and self.max_select != 1:
            raise ValidationError("Single choice addon groups must have max_select = 1.")

    def __str__(self) -> str:
        return f"{self.menu_item.name} - {self.name}"


class AddonOption(TenantScopedModel):
    group = models.ForeignKey(
        AddonGroup,
        on_delete=models.CASCADE,
        related_name="options",
    )
    name = models.CharField(max_length=100)
    price_delta = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    is_available = models.BooleanField(default=True, db_index=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(price_delta__gte=0),
                name="addon_option_price_delta_non_negative",
            ),
            models.UniqueConstraint(
                fields=["group", "name"],
                name="uniq_addon_option_name_per_group",
            ),
        ]

    def clean(self):
        if self.group_id and self.group.restaurant_id != self.restaurant_id:
            raise ValidationError("Addon option group must belong to the same restaurant.")

    def __str__(self) -> str:
        return f"{self.name} (+{self.price_delta})"
