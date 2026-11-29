from django.urls import path

from .views import PublicOrderCreateView, PublicOrderDetailView

urlpatterns = [
    path("menu/<str:qr_token>/orders/", PublicOrderCreateView.as_view(), name="public-order-create"),
    path("orders/<str:public_token>/", PublicOrderDetailView.as_view(), name="public-order-detail"),
]
