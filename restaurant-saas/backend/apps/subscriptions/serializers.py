import secrets

from django.db import transaction
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import User
from apps.core.money import ZERO, quantize_money
from apps.menu.models import MenuItem
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole

from .models import (
    BillingCycle,
    RestaurantSubscription,
    SubscriptionInvoice,
    SubscriptionPlan,
    SubscriptionStatus,
)
from .services import compute_subscription_period, get_synced_subscription


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = [
            "id",
            "code",
            "name",
            "description",
            "monthly_price",
            "yearly_price",
            "trial_days",
            "max_tables",
            "max_menu_items",
            "max_staff",
            "weekly_scan_limit",
            "customer_data_enabled",
            "whatsapp_notifications_enabled",
            "kds_enabled",
            "analytics_enabled",
            "is_recommended",
            "is_custom",
            "badge_text",
            "features",
            "is_active",
            "sort_order",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class SubscriptionInvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionInvoice
        fields = [
            "id",
            "invoice_number",
            "plan_name_snapshot",
            "amount",
            "currency",
            "status",
            "billing_period_start",
            "billing_period_end",
            "created_at",
        ]
        read_only_fields = fields


class RestaurantSubscriptionSerializer(serializers.ModelSerializer):
    plan = SubscriptionPlanSerializer(read_only=True)
    usage = serializers.SerializerMethodField()
    invoices = SubscriptionInvoiceSerializer(many=True, read_only=True)

    class Meta:
        model = RestaurantSubscription
        fields = [
            "id",
            "restaurant",
            "plan",
            "status",
            "billing_cycle",
            "current_period_start",
            "current_period_end",
            "trial_ends_at",
            "cancel_at_period_end",
            "usage",
            "invoices",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_usage(self, obj: RestaurantSubscription):
        r = obj.restaurant
        return {
            "tables": DiningTable.objects.for_tenant(r).count(),
            "menu_items": MenuItem.objects.for_tenant(r).count(),
            "staff": StaffMembership.objects.for_tenant(r).filter(is_active=True).count(),
        }


class ChangePlanSerializer(serializers.Serializer):
    plan_id = serializers.UUIDField()
    billing_cycle = serializers.ChoiceField(
        choices=BillingCycle.choices,
        default=BillingCycle.MONTHLY,
    )


class AssignPlatformSubscriptionSerializer(serializers.Serializer):
    plan_id = serializers.UUIDField()
    status = serializers.ChoiceField(
        choices=SubscriptionStatus.choices,
        required=False,
        allow_null=True,
    )
    billing_cycle = serializers.ChoiceField(
        choices=BillingCycle.choices,
        default=BillingCycle.MONTHLY,
    )
    period_days = serializers.IntegerField(min_value=1, max_value=3650, required=False, allow_null=True)


class PlatformTenantSerializer(serializers.ModelSerializer):
    current_plan_name = serializers.SerializerMethodField()
    current_plan_code = serializers.SerializerMethodField()
    subscription_status = serializers.SerializerMethodField()
    billing_cycle = serializers.SerializerMethodField()
    current_period_end = serializers.SerializerMethodField()
    trial_ends_at = serializers.SerializerMethodField()
    tables_count = serializers.IntegerField(read_only=True, default=0)
    orders_count = serializers.IntegerField(read_only=True, default=0)
    staff_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Restaurant
        fields = [
            "id",
            "name",
            "slug",
            "cuisine_type",
            "currency",
            "currency_symbol",
            "is_active",
            "accepting_orders",
            "whatsapp_enabled",
            "whatsapp_notify_phone",
            "current_plan_name",
            "current_plan_code",
            "subscription_status",
            "billing_cycle",
            "current_period_end",
            "trial_ends_at",
            "tables_count",
            "orders_count",
            "staff_count",
            "created_at",
        ]
        read_only_fields = ["id", "slug", "created_at"]

    def _get_sub(self, obj: Restaurant) -> RestaurantSubscription | None:
        if not hasattr(obj, "_cached_synced_sub"):
            obj._cached_synced_sub = get_synced_subscription(obj)
        return obj._cached_synced_sub

    def get_current_plan_name(self, obj: Restaurant) -> str:
        sub = self._get_sub(obj)
        return sub.plan.name if sub else "Unassigned"

    def get_current_plan_code(self, obj: Restaurant) -> str:
        sub = self._get_sub(obj)
        return sub.plan.code if sub else ""

    def get_subscription_status(self, obj: Restaurant) -> str:
        sub = self._get_sub(obj)
        return sub.status if sub else "NONE"

    def get_billing_cycle(self, obj: Restaurant) -> str:
        sub = self._get_sub(obj)
        return sub.billing_cycle if sub else ""

    def get_current_period_end(self, obj: Restaurant):
        sub = self._get_sub(obj)
        return sub.current_period_end if sub else None

    def get_trial_ends_at(self, obj: Restaurant):
        sub = self._get_sub(obj)
        return sub.trial_ends_at if sub else None


class PlatformCreateTenantSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    slug = serializers.SlugField(max_length=180)
    cuisine_type = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    currency = serializers.CharField(max_length=8, default="USD")
    currency_symbol = serializers.CharField(max_length=8, default="$")
    owner_email = serializers.EmailField()
    owner_name = serializers.CharField(max_length=150)
    owner_password = serializers.CharField(min_length=8, default="OwnerPass123!")
    plan_id = serializers.UUIDField()
    billing_cycle = serializers.ChoiceField(choices=BillingCycle.choices, default=BillingCycle.MONTHLY)

    def validate_slug(self, value: str) -> str:
        if Restaurant.objects.filter(slug=value).exists():
            raise serializers.ValidationError("A restaurant with this slug already exists.")
        return value

    def validate_owner_email(self, value: str) -> str:
        return value.strip().lower()

    @transaction.atomic
    def provision(self) -> Restaurant:
        plan = SubscriptionPlan.objects.filter(pk=self.validated_data["plan_id"], is_active=True).first()
        if plan is None:
            raise serializers.ValidationError({"plan_id": "Selected subscription plan was not found or is inactive."})

        restaurant = Restaurant.objects.create(
            name=self.validated_data["name"],
            slug=self.validated_data["slug"],
            cuisine_type=self.validated_data.get("cuisine_type", ""),
            currency=self.validated_data["currency"],
            currency_symbol=self.validated_data["currency_symbol"],
        )

        owner_email = self.validated_data["owner_email"]
        user, created = User.objects.get_or_create(
            email=owner_email,
            defaults={"full_name": self.validated_data["owner_name"]},
        )
        if created:
            user.set_password(self.validated_data["owner_password"])
            user.save(update_fields=["password"])

        has_default = StaffMembership.objects.filter(user=user, is_default=True).exists()
        StaffMembership.objects.create(
            restaurant=restaurant,
            user=user,
            role=StaffRole.OWNER,
            is_default=not has_default,
        )

        requested_cycle = self.validated_data["billing_cycle"]
        now = timezone.now()
        resolved_status, resolved_cycle, period_end, trial_ends_at = compute_subscription_period(
            plan, requested_cycle, now=now
        )
        sub = RestaurantSubscription.objects.create(
            restaurant=restaurant,
            plan=plan,
            status=resolved_status,
            billing_cycle=resolved_cycle,
            current_period_start=now,
            current_period_end=period_end,
            trial_ends_at=trial_ends_at,
        )

        if resolved_cycle == BillingCycle.TRIAL:
            amount = ZERO
        elif resolved_cycle == BillingCycle.YEARLY:
            amount = quantize_money(plan.yearly_price)
        else:
            amount = quantize_money(plan.monthly_price)

        SubscriptionInvoice.objects.create(
            restaurant=restaurant,
            subscription=sub,
            invoice_number=f"INV-{now.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}",
            plan_name_snapshot=plan.name,
            amount=amount,
            currency=restaurant.currency,
            status="PAID",
            billing_period_start=now,
            billing_period_end=period_end,
        )
        return restaurant
