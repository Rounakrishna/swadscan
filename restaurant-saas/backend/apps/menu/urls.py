from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import AddonGroupViewSet, AddonOptionViewSet, CategoryViewSet, MenuItemViewSet

router = DefaultRouter()
router.register("categories", CategoryViewSet, basename="menu-categories")
router.register("items", MenuItemViewSet, basename="menu-items")
router.register("addon-groups", AddonGroupViewSet, basename="menu-addon-groups")
router.register("addon-options", AddonOptionViewSet, basename="menu-addon-options")

urlpatterns = [
    path("", include(router.urls)),
]
