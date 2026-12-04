import secrets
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
from .services import (
    compute_subscription_period,
    sync_all_due_subscriptions,
    sync_subscription_if_needed,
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
        sync_subscription_if_needed(sub)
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

        requested_cycle = serializer.validated_data["billing_cycle"]
        sub = RestaurantSubscription.objects.select_for_update().filter(restaurant=tenant).first()

        is_trial_request = plan.trial_days > 0 or requested_cycle == BillingCycle.TRIAL
        if sub is not None and is_trial_request:
            raise ValidationError(
                {
                    "plan_id": (
                        "The 7-day free trial is only available once during initial onboarding. "
                        "Choose Monthly or Yearly billing on a paid plan."
                    )
                }
            )

        if plan.is_custom:
            raise ValidationError(
                {
                    "plan_id": (
                        "Custom Digital Solutions is tailored per project. "
                        "Click Discuss Your Project to request onboarding via SwadScan Admin."
                    )
                }
            )

        now = timezone.now()
        resolved_status, resolved_cycle, period_end, trial_ends_at = compute_subscription_period(
            plan, requested_cycle, now=now
        )

        old_plan_code = sub.plan.code if sub else "none"
        if sub is None:
            sub = RestaurantSubscription.objects.create(
                restaurant=tenant,
                plan=plan,
                status=resolved_status,
                billing_cycle=resolved_cycle,
                current_period_start=now,
                current_period_end=period_end,
                trial_ends_at=trial_ends_at,
            )
        else:
            sub.plan = plan
            sub.status = resolved_status
            sub.billing_cycle = resolved_cycle
            sub.current_period_start = now
            sub.current_period_end = period_end
            sub.trial_ends_at = trial_ends_at
            sub.cancel_at_period_end = False
            sub.save()

        if resolved_cycle == BillingCycle.TRIAL:
            amount = ZERO
        elif resolved_cycle == BillingCycle.YEARLY:
            amount = quantize_money(plan.yearly_price)
        else:
            amount = quantize_money(plan.monthly_price)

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
            metadata={"from_plan": old_plan_code, "to_plan": plan.code, "billing_cycle": resolved_cycle},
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
        sync_all_due_subscriptions()
        total_tenants = Restaurant.objects.count()
        active_tenants = Restaurant.objects.filter(is_active=True).count()
        active_subs = RestaurantSubscription.objects.select_related("plan").filter(
            status__in=[SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING]
        )

        mrr = ZERO
        for sub in active_subs:
            if (
                sub.billing_cycle == BillingCycle.TRIAL
                or sub.plan.trial_days > 0
                or sub.plan.is_custom
            ):
                continue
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

    def list(self, request, *args, **kwargs):
        sync_all_due_subscriptions()
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        sync_all_due_subscriptions()
        return super().retrieve(request, *args, **kwargs)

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

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        restaurant = Restaurant.objects.select_for_update().filter(pk=kwargs["pk"]).first()
        if restaurant is None:
            raise NotFound("Restaurant not found.")

        tenant_id = str(restaurant.id)
        tenant_name = restaurant.name
        tenant_slug = restaurant.slug
        tables_deleted = DiningTable.objects.for_tenant(restaurant).count()
        orders_deleted = Order.objects.for_tenant(restaurant).count()
        staff_removed = StaffMembership.objects.for_tenant(restaurant).count()

        # Orders reference DiningTable with PROTECT, so delete orders before cascading Restaurant.
        Order.objects.filter(restaurant=restaurant).delete()
        restaurant.delete()

        record_audit_log(
            restaurant=None,
            actor=request.user,
            action="platform.tenant_deleted",
            resource_type="Restaurant",
            resource_id=tenant_id,
            metadata={
                "name": tenant_name,
                "slug": tenant_slug,
                "tables_deleted": tables_deleted,
                "orders_deleted": orders_deleted,
                "staff_removed": staff_removed,
            },
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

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
        requested_cycle = serializer.validated_data["billing_cycle"]
        resolved_status, resolved_cycle, period_end, trial_ends_at = compute_subscription_period(
            plan,
            requested_cycle,
            now=now,
            status_override=serializer.validated_data.get("status"),
            period_days_override=serializer.validated_data.get("period_days"),
        )
        sub, _ = RestaurantSubscription.objects.update_or_create(
            restaurant=restaurant,
            defaults={
                "plan": plan,
                "status": resolved_status,
                "billing_cycle": resolved_cycle,
                "current_period_start": now,
                "current_period_end": period_end,
                "trial_ends_at": trial_ends_at,
                "cancel_at_period_end": False,
            },
        )
        record_audit_log(
            restaurant=restaurant,
            actor=request.user,
            action="platform.subscription_assigned",
            resource_type="RestaurantSubscription",
            resource_id=sub.id,
            metadata={
                "plan": plan.code,
                "status": sub.status,
                "billing_cycle": sub.billing_cycle,
                "current_period_end": sub.current_period_end.isoformat(),
            },
            request=request,
        )
        return Response(RestaurantSubscriptionSerializer(sub).data)
