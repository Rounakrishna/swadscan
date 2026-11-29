from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import TenantAuditLogViewSet

router = DefaultRouter()
router.register("audit-logs", TenantAuditLogViewSet, basename="tenant-audit-logs")

urlpatterns = [
    path("", include(router.urls)),
]
