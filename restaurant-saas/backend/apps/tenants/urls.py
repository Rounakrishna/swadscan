from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import RestaurantSettingsView, StaffMembershipViewSet

router = DefaultRouter()
router.register("staff", StaffMembershipViewSet, basename="tenant-staff")

urlpatterns = [
    path("settings/", RestaurantSettingsView.as_view(), name="tenant-settings"),
    path("", include(router.urls)),
]
