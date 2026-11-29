from django.urls import path

from .views import PublicTableMenuView

urlpatterns = [
    path("menu/<str:qr_token>/", PublicTableMenuView.as_view(), name="public-qr-menu"),
]
