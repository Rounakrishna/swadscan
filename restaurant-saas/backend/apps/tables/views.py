from django.db.models import Prefetch
from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit_log
from apps.menu.models import AddonGroup, AddonOption, Category, MenuItem
from apps.menu.serializers import PublicMenuCategorySerializer
from apps.subscriptions.models import RestaurantSubscription, SubscriptionStatus
from apps.subscriptions.quotas import enforce_table_quota
from apps.tenants.mixins import TenantScopedViewSetMixin
from apps.tenants.permissions import HasRestaurantMembership, IsRestaurantManager

from .models import DiningTable
from .serializers import DiningTableSerializer
from .services import build_menu_qr_url, generate_qr_svg


class DiningTableViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = DiningTable.objects.all()
    serializer_class = DiningTableSerializer
    filterset_fields = ["is_active", "section"]
    search_fields = ["table_number", "section"]

    def get_permissions(self):
        if self.action in {"list", "retrieve", "qr_svg"}:
            return [IsAuthenticated(), HasRestaurantMembership()]
        return [IsAuthenticated(), IsRestaurantManager()]

    def perform_create(self, serializer):
        tenant = self.get_tenant()
        enforce_table_quota(tenant)
        table = serializer.save(restaurant=tenant)
        record_audit_log(
            restaurant=tenant,
            actor=self.request.user,
            action="table.created",
            resource_type="DiningTable",
            resource_id=table.id,
            metadata={"table_number": table.table_number, "section": table.section},
            request=self.request,
        )

    def perform_update(self, serializer):
        table = serializer.save()
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="table.updated",
            resource_type="DiningTable",
            resource_id=table.id,
            metadata={"table_number": table.table_number, "is_active": table.is_active},
            request=self.request,
        )

    def perform_destroy(self, instance):
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="table.deleted",
            resource_type="DiningTable",
            resource_id=instance.id,
            metadata={"table_number": instance.table_number},
            request=self.request,
        )
        instance.delete()

    @action(detail=True, methods=["post"], url_path="rotate-qr")
    def rotate_qr(self, request, pk=None):
        table = self.get_object()
        table.rotate_qr_token()
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=request.user,
            action="table.qr_rotated",
            resource_type="DiningTable",
            resource_id=table.id,
            metadata={"table_number": table.table_number},
            request=request,
        )
        return Response(DiningTableSerializer(table).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="qr-svg")
    def qr_svg(self, request, pk=None):
        table = self.get_object()
        svg_xml = generate_qr_svg(build_menu_qr_url(table.qr_token))
        response = HttpResponse(svg_xml, content_type="image/svg+xml")
        if request.query_params.get("download") in {"1", "true"}:
            filename = f"table-{table.table_number}-qr.svg".replace(" ", "_")
            response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response


class PublicTableMenuView(APIView):
    """Unauthenticated QR menu lookup resolving tenant strictly from table qr_token."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request, qr_token: str):
        table = (
            DiningTable.objects.select_related("restaurant")
            .filter(qr_token=qr_token)
            .first()
        )
        if table is None:
            raise NotFound("Invalid or expired QR code. Please ask your server for assistance.")

        restaurant = table.restaurant
        if not restaurant.is_active or not table.is_active:
            raise PermissionDenied("This table or restaurant is currently unavailable.")

        sub = RestaurantSubscription.objects.filter(restaurant=restaurant).first()
        sub_active = True if sub is None else sub.status in {
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.TRIALING,
        }

        categories = (
            Category.objects.for_tenant(restaurant)
            .filter(is_active=True)
            .prefetch_related(
                Prefetch(
                    "items",
                    queryset=MenuItem.objects.prefetch_related(
                        Prefetch(
                            "addon_groups",
                            queryset=AddonGroup.objects.prefetch_related(
                                Prefetch(
                                    "options",
                                    queryset=AddonOption.objects.filter(is_available=True).order_by(
                                        "sort_order", "name"
                                    ),
                                )
                            ).order_by("sort_order", "name"),
                        )
                    ).order_by("sort_order", "name"),
                )
            )
            .order_by("sort_order", "name")
        )

        return Response(
            {
                "restaurant": {
                    "id": str(restaurant.id),
                    "name": restaurant.name,
                    "slug": restaurant.slug,
                    "description": restaurant.description,
                    "cuisine_type": restaurant.cuisine_type,
                    "logo_url": restaurant.logo_url,
                    "cover_image_url": restaurant.cover_image_url,
                    "primary_color": restaurant.primary_color,
                    "currency": restaurant.currency,
                    "currency_symbol": restaurant.currency_symbol,
                    "tax_rate_percent": str(restaurant.tax_rate_percent),
                    "service_charge_percent": str(restaurant.service_charge_percent),
                    "accepting_orders": bool(restaurant.accepting_orders and sub_active),
                },
                "table": {
                    "id": str(table.id),
                    "table_number": table.table_number,
                    "section": table.section,
                    "capacity": table.capacity,
                },
                "categories": PublicMenuCategorySerializer(categories, many=True).data,
            }
        )
