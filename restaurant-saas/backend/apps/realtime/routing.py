from django.urls import path

from .consumers import (
    CustomerOrderTrackerConsumer,
    KitchenDisplayConsumer,
    StaffOrderBoardConsumer,
)

websocket_urlpatterns = [
    path("ws/orders/", StaffOrderBoardConsumer.as_asgi()),
    path("ws/kds/", KitchenDisplayConsumer.as_asgi()),
    path("ws/public/orders/<str:public_token>/", CustomerOrderTrackerConsumer.as_asgi()),
]
