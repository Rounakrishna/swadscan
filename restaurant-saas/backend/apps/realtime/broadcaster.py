import json
import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.serializers.json import DjangoJSONEncoder

logger = logging.getLogger(__name__)


def tenant_orders_group(restaurant_id) -> str:
    return f"tenant_{restaurant_id}_orders"


def tenant_kds_group(restaurant_id) -> str:
    return f"tenant_{restaurant_id}_kds"


def customer_order_group(public_token: str) -> str:
    return f"order_{public_token}"


def broadcast_order_event(event_type: str, order_payload: dict) -> None:
    """Broadcast order lifecycle events to restaurant dashboard, KDS, and customer tracker."""
    channel_layer = get_channel_layer()
    if channel_layer is None:
        return

    safe_payload = json.loads(json.dumps(order_payload, cls=DjangoJSONEncoder))
    restaurant_id = safe_payload.get("restaurant")
    public_token = safe_payload.get("public_token")
    message = {
        "type": "order.event",
        "event": event_type,
        "order": safe_payload,
    }

    groups = []
    if restaurant_id:
        groups.append(tenant_orders_group(restaurant_id))
        groups.append(tenant_kds_group(restaurant_id))
    if public_token:
        groups.append(customer_order_group(public_token))

    for group_name in groups:
        try:
            async_to_sync(channel_layer.group_send)(group_name, message)
        except Exception as exc:  # pragma: no cover - defensive when Redis down locally
            logger.warning("Channel broadcast skipped for %s: %s", group_name, exc)
