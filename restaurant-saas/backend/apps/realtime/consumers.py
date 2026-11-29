from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.orders.models import Order
from apps.tenants.models import StaffMembership

from .broadcaster import customer_order_group, tenant_kds_group, tenant_orders_group


@database_sync_to_async
def _resolve_ws_membership(user, requested_restaurant_id: str | None):
    if not user or not getattr(user, "is_authenticated", False):
        return None
    qs = StaffMembership.objects.select_related("restaurant").filter(
        user=user,
        is_active=True,
        restaurant__is_active=True,
    )
    if requested_restaurant_id:
        try:
            return qs.filter(restaurant_id=requested_restaurant_id).first()
        except ValueError:
            return None
    return qs.order_by("-is_default", "created_at").first()


@database_sync_to_async
def _order_exists_by_public_token(public_token: str) -> bool:
    return Order.objects.filter(public_token=public_token).exists()


class _BaseTenantOrderConsumer(AsyncJsonWebsocketConsumer):
    channel_kind = "orders"

    def _group_name(self, restaurant_id) -> str:
        if self.channel_kind == "kds":
            return tenant_kds_group(restaurant_id)
        return tenant_orders_group(restaurant_id)

    async def connect(self):
        user = self.scope.get("user")
        query = parse_qs(self.scope.get("query_string", b"").decode("utf-8"))
        requested_id = query.get("restaurant_id", [None])[0]
        membership = await _resolve_ws_membership(user, requested_id)
        if membership is None:
            await self.close(code=4403)
            return

        self.restaurant_id = str(membership.restaurant_id)
        self.group_name = self._group_name(self.restaurant_id)
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await self.send_json(
            {
                "event": "connection.ready",
                "channel": self.channel_kind,
                "restaurant_id": self.restaurant_id,
            }
        )

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def order_event(self, event):
        await self.send_json(
            {
                "event": event["event"],
                "order": event["order"],
            }
        )


class StaffOrderBoardConsumer(_BaseTenantOrderConsumer):
    channel_kind = "orders"


class KitchenDisplayConsumer(_BaseTenantOrderConsumer):
    channel_kind = "kds"


class CustomerOrderTrackerConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        public_token = self.scope["url_route"]["kwargs"].get("public_token", "")
        if not public_token or not await _order_exists_by_public_token(public_token):
            await self.close(code=4404)
            return

        self.group_name = customer_order_group(public_token)
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await self.send_json(
            {
                "event": "connection.ready",
                "channel": "customer_order",
                "public_token": public_token,
            }
        )

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def order_event(self, event):
        await self.send_json(
            {
                "event": event["event"],
                "order": event["order"],
            }
        )
