from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import DiningTableViewSet

router = DefaultRouter()
router.register("", DiningTableViewSet, basename="tenant-tables")

urlpatterns = [
    path("", include(router.urls)),
]
