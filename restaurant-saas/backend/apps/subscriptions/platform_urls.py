from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.audit.views import PlatformAuditLogViewSet
from apps.notifications.views import PlatformNotificationLogViewSet

from .views import PlatformOverviewView, PlatformPlanViewSet, PlatformTenantViewSet

router = DefaultRouter()
router.register("tenants", PlatformTenantViewSet, basename="platform-tenants")
router.register("plans", PlatformPlanViewSet, basename="platform-plans")
router.register("notifications", PlatformNotificationLogViewSet, basename="platform-notifications")
router.register("audit-logs", PlatformAuditLogViewSet, basename="platform-audit-logs")

urlpatterns = [
    path("overview/", PlatformOverviewView.as_view(), name="platform-overview"),
    path("", include(router.urls)),
]
