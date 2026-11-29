import secrets
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Sum
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit_log
from apps.core.money import ZERO, quantize_money
from apps.menu.models import MenuItem
from apps.notifications.models import NotificationLog, NotificationStatus
from apps.orders.models import Order, OrderStatus
from apps.tables.models import DiningTable
from apps.tenants.context import resolve_tenant_context
from apps.tenants.models import Restaurant, StaffMembership
from apps.tenants.permissions import HasRestaurantMembership, IsPlatformAdmin, IsRestaurantOwner

from .models import (
    BillingCycle,
    RestaurantSubscription,
    SubscriptionInvoice,
    SubscriptionPlan,
    SubscriptionStatus,
)
from .serializers import (
    AssignPlatformSubscriptionSerializer,
    ChangePlanSerializer,
    PlatformCreateTenantSerializer,
    PlatformTenantSerializer,
    RestaurantSubscriptionSerializer,
    SubscriptionPlanSerializer,
)


class ActiveSubscriptionPlansView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses={200: SubscriptionPlanSerializer(many=True)})
    def get(self, request):
        plans = SubscriptionPlan.objects.filter(is_active=True).order_by("sort_order", "monthly_price")
        return Response(SubscriptionPlanSerializer(plans, many=True).data)


class CurrentTenantSubscriptionView(APIView):
    permission_classes = [IsAuthenticated, HasRestaurantMembership]

    @extend_schema(responses={200: RestaurantSubscriptionSerializer})
    def get(self, request):
        tenant, _ = resolve_tenant_context(request)
        sub = (
            RestaurantSubscription.objects.select_related("plan", "restaurant")
            .prefetch_related("invoices")
            .filter(restaurant=tenant)
            .first()
        )
        if sub is None:
            raise NotFound("No subscription record found for this restaurant.")
        return Response(RestaurantSubscriptionSerializer(sub).data)


class ChangeTenantPlanView(APIView):
    permission_classes = [IsAuthenticated, IsRestaurantOwner]

    @extend_schema(request=ChangePlanSerializer, responses={200: RestaurantSubscriptionSerializer})
    @transaction.atomic
    def post(self, request):
        tenant, _ = resolve_tenant_context(request)
        serializer = ChangePlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        plan = SubscriptionPlan.objects.filter(
            pk=serializer.validated_data["plan_id"],
            is_active=True,
        ).first()
        if plan is None:
            raise NotFound("Requested subscription plan not found or inactive.")

        tables_count = DiningTable.objects.for_tenant(tenant).count()
        items_count = MenuItem.objects.for_tenant(tenant).count()
        staff_count = StaffMembership.objects.for_tenant(tenant).filter(is_active=True).count()

        if tables_count > plan.max_tables:
            raise ValidationError(
                {"plan_id": f"Current table count ({tables_count}) exceeds {plan.name} limit ({plan.max_tables})."}
            )
        if items_count > plan.max_menu_items:
            raise ValidationError(
                {"plan_id": f"Current menu item count ({items_count}) exceeds {plan.name} limit ({plan.max_menu_items})."}
            )
        if staff_count > plan.max_staff:
            raise ValidationError(
                {"plan_id": f"Current active staff ({staff_count}) exceeds {plan.name} limit ({plan.max_staff})."}
            )

        cycle = serializer.validated_data["billing_cycle"]
        now = timezone.now()
        period_end = now + timedelta(days=365 if cycle == BillingCycle.YEARLY else 30)

        sub = RestaurantSubscription.objects.select_for_update().filter(restaurant=tenant).first()
        old_plan_code = sub.plan.code if sub else "none"
        if sub is None:
            sub = RestaurantSubscription.objects.create(
                restaurant=tenant,
                plan=plan,
                status=SubscriptionStatus.ACTIVE,
                billing_cycle=cycle,
                current_period_start=now,
                current_period_end=period_end,
            )
        else:
            sub.plan = plan
            sub.status = SubscriptionStatus.ACTIVE
            sub.billing_cycle = cycle
            sub.current_period_start = now
            sub.current_period_end = period_end
            sub.cancel_at_period_end = False
            sub.save()

        amount = quantize_money(plan.yearly_price if cycle == BillingCycle.YEARLY else plan.monthly_price)
        SubscriptionInvoice.objects.create(
            restaurant=tenant,
            subscription=sub,
            invoice_number=f"INV-{now.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}",
            plan_name_snapshot=plan.name,
            amount=amount,
            currency=tenant.currency,
            status="PAID",
            billing_period_start=now,
            billing_period_end=period_end,
        )

        record_audit_log(
            restaurant=tenant,
            actor=request.user,
            action="subscription.plan_changed",
            resource_type="RestaurantSubscription",
            resource_id=sub.id,
            metadata={"from_plan": old_plan_code, "to_plan": plan.code, "billing_cycle": cycle},
            request=request,
        )

        sub = (
            RestaurantSubscription.objects.select_related("plan", "restaurant")
            .prefetch_related("invoices")
            .get(pk=sub.pk)
        )
        return Response(RestaurantSubscriptionSerializer(sub).data)


class PlatformOverviewView(APIView):
    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        total_tenants = Restaurant.objects.count()
        active_tenants = Restaurant.objects.filter(is_active=True).count()
        active_subs = RestaurantSubscription.objects.select_related("plan").filter(
            status__in=[SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING]
        )

        mrr = ZERO
        for sub in active_subs:
            if sub.billing_cycle == BillingCycle.YEARLY:
                mrr = quantize_money(mrr + (sub.plan.yearly_price / Decimal("12.00")))
            else:
                mrr = quantize_money(mrr + sub.plan.monthly_price)

        order_agg = Order.objects.exclude(status=OrderStatus.CANCELLED).aggregate(
            total_orders=Count("id"),
            total_gmv=Sum("total_amount"),
        )
        sent_alerts = NotificationLog.objects.filter(status=NotificationStatus.SENT).count()
        failed_alerts = NotificationLog.objects.filter(status=NotificationStatus.FAILED).count()

        return Response(
            {
                "total_tenants": total_tenants,
                "active_tenants": active_tenants,
                "active_subscriptions": active_subs.count(),
                "estimated_mrr": str(mrr),
                "total_orders": order_agg["total_orders"] or 0,
                "platform_gmv": str(quantize_money(order_agg["total_gmv"] or ZERO)),
                "notifications_sent": sent_alerts,
                "notifications_failed": failed_alerts,
            }
        )


class PlatformPlanViewSet(viewsets.ModelViewSet):
    queryset = SubscriptionPlan.objects.all().order_by("sort_order", "monthly_price")
    serializer_class = SubscriptionPlanSerializer
    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def perform_create(self, serializer):
        plan = serializer.save()
        record_audit_log(
            actor=self.request.user,
            action="platform.plan_created",
            resource_type="SubscriptionPlan",
            resource_id=plan.id,
            metadata={"code": plan.code, "monthly_price": str(plan.monthly_price)},
            request=self.request,
        )

    def perform_update(self, serializer):
        plan = serializer.save()
        record_audit_log(
            actor=self.request.user,
            action="platform.plan_updated",
            resource_type="SubscriptionPlan",
            resource_id=plan.id,
            metadata={"code": plan.code, "is_active": plan.is_active},
            request=self.request,
        )


class PlatformTenantViewSet(viewsets.ModelViewSet):
    queryset = Restaurant.objects.annotate(
        tables_count=Count("tables_diningtable_records", distinct=True),
        orders_count=Count("orders_order_records", distinct=True),
        staff_count=Count("tenants_staffmembership_records", distinct=True),
    ).order_by("-created_at")
    serializer_class = PlatformTenantSerializer
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    search_fields = ["name", "slug", "cuisine_type"]
    filterset_fields = ["is_active", "accepting_orders"]

    def create(self, request, *args, **kwargs):
        serializer = PlatformCreateTenantSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        restaurant = serializer.provision()
        record_audit_log(
            restaurant=restaurant,
            actor=request.user,
            action="platform.tenant_provisioned",
            resource_type="Restaurant",
            resource_id=restaurant.id,
            metadata={"slug": restaurant.slug},
            request=request,
        )
        obj = self.get_queryset().get(pk=restaurant.pk)
        return Response(PlatformTenantSerializer(obj).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        tenant = serializer.save()
        record_audit_log(
            restaurant=tenant,
            actor=self.request.user,
            action="platform.tenant_updated",
            resource_type="Restaurant",
            resource_id=tenant.id,
            metadata={"is_active": tenant.is_active, "accepting_orders": tenant.accepting_orders},
            request=self.request,
        )

    @action(detail=True, methods=["post"], url_path="assign-subscription")
    @transaction.atomic
    def assign_subscription(self, request, pk=None):
        restaurant = self.get_object()
        serializer = AssignPlatformSubscriptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        plan = SubscriptionPlan.objects.filter(pk=serializer.validated_data["plan_id"]).first()
        if plan is None:
            raise NotFound("Plan not found.")

        now = timezone.now()
        cycle = serializer.validated_data["billing_cycle"]
        period_end = now + timedelta(days=365 if cycle == BillingCycle.YEARLY else 30)
        sub, _ = RestaurantSubscription.objects.update_or_create(
            restaurant=restaurant,
            defaults={
                "plan": plan,
                "status": serializer.validated_data["status"],
                "billing_cycle": cycle,
                "current_period_start": now,
                "current_period_end": period_end,
            },
        )
        record_audit_log(
            restaurant=restaurant,
            actor=request.user,
            action="platform.subscription_assigned",
            resource_type="RestaurantSubscription",
            resource_id=sub.id,
            metadata={"plan": plan.code, "status": sub.status},
            request=request,
        )
        return Response(RestaurantSubscriptionSerializer(sub).data)
