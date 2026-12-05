from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import RestaurantBrandingView, RestaurantSettingsView, StaffMembershipViewSet

router = DefaultRouter()
router.register("staff", StaffMembershipViewSet, basename="tenant-staff")

urlpatterns = [
    path("settings/", RestaurantSettingsView.as_view(), name="tenant-settings"),
    path("branding/", RestaurantBrandingView.as_view(), name="tenant-branding"),
    path("", include(router.urls)),
]
