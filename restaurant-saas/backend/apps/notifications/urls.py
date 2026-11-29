from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import NotificationConfigStatusView, NotificationLogViewSet

router = DefaultRouter()
router.register("logs", NotificationLogViewSet, basename="notification-logs")

urlpatterns = [
    path("config-status/", NotificationConfigStatusView.as_view(), name="notification-config-status"),
    path("", include(router.urls)),
]
