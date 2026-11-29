from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated

from apps.tenants.mixins import TenantScopedViewSetMixin
from apps.tenants.permissions import IsPlatformAdmin, IsRestaurantManager

from .models import AuditLog
from .serializers import AuditLogSerializer


class TenantAuditLogViewSet(TenantScopedViewSetMixin, viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related("restaurant", "actor").all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAuthenticated, IsRestaurantManager]
    filterset_fields = ["action", "resource_type"]
    search_fields = ["action", "resource_type", "actor_email_snapshot", "resource_id"]


class PlatformAuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related("restaurant", "actor").all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    filterset_fields = ["restaurant", "action", "resource_type"]
    search_fields = ["action", "resource_type", "actor_email_snapshot", "restaurant__name"]
