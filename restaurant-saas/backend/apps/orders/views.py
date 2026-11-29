from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.tenants.mixins import TenantScopedViewSetMixin
from apps.tenants.permissions import IsOrderStaff

from .models import Order, OrderStatus
from .serializers import (
    OrderSerializer,
    OrderStatusTransitionSerializer,
    PublicOrderCreateSerializer,
)
from .services import place_public_order, transition_order_status


class OrderViewSet(TenantScopedViewSetMixin, viewsets.ReadOnlyModelViewSet):
    queryset = (
        Order.objects.select_related("restaurant", "table", "handled_by")
        .prefetch_related("items__addons")
        .all()
    )
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated, IsOrderStaff]
    filterset_fields = ["status", "table"]
    search_fields = ["order_number", "customer_name", "table__table_number"]

    def get_queryset(self):
        qs = super().get_queryset()
        active_only = self.request.query_params.get("active_only")
        if active_only and active_only.lower() in {"1", "true", "yes"}:
            qs = qs.exclude(status__in=[OrderStatus.SERVED, OrderStatus.CANCELLED])
        return qs

    @action(detail=True, methods=["post"], url_path="transition")
    def transition(self, request, pk=None):
        serializer = OrderStatusTransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.get_tenant()
        membership = self.get_tenant_membership()
        updated = transition_order_status(
            restaurant=tenant,
            order_id=pk,
            target_status=serializer.validated_data["status"],
            actor_user=request.user,
            actor_role=membership.role,
            cancellation_reason=serializer.validated_data.get("cancellation_reason", ""),
            request=request,
        )
        return Response(OrderSerializer(updated).data)


class PublicOrderCreateView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=PublicOrderCreateSerializer, responses={201: OrderSerializer})
    def post(self, request, qr_token: str):
        serializer = PublicOrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        header_key = request.headers.get("Idempotency-Key", "").strip()
        body_key = serializer.validated_data.get("idempotency_key", "").strip()
        idempotency_key = header_key or body_key

        order, created = place_public_order(
            qr_token=qr_token,
            validated_payload=serializer.validated_data,
            idempotency_key=idempotency_key,
            request=request,
        )
        resp_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(
            {
                "idempotent_replay": not created,
                "order": OrderSerializer(order).data,
            },
            status=resp_status,
        )


class PublicOrderDetailView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(responses={200: OrderSerializer})
    def get(self, request, public_token: str):
        order = (
            Order.objects.select_related("restaurant", "table")
            .prefetch_related("items__addons")
            .filter(public_token=public_token)
            .first()
        )
        if order is None:
            raise NotFound("Order not found.")
        return Response(OrderSerializer(order).data)
