import logging

from django.db import transaction

from apps.notifications.models import (
    NotificationChannel,
    NotificationLog,
    NotificationStatus,
    OutboxEvent,
)

logger = logging.getLogger(__name__)


def create_order_notification_outbox(*, order, event_type: str, extra_payload: dict | None = None) -> OutboxEvent:
    """
    Create an OutboxEvent + PENDING NotificationLog inside the caller's atomic transaction,
    then schedule Celery dispatch via transaction.on_commit.
    """
    restaurant = order.restaurant
    payload = {
        "order_id": str(order.id),
        "order_number": order.order_number,
        "table_number": order.table.table_number,
        "total_amount": str(order.total_amount),
        "currency_symbol": order.currency_snapshot,
        "status": order.status,
        "customer_name": order.customer_name,
        **(extra_payload or {}),
    }

    outbox = OutboxEvent.objects.create(
        restaurant=restaurant,
        event_type=event_type,
        aggregate_type="Order",
        aggregate_id=order.id,
        payload=payload,
    )

    NotificationLog.objects.create(
        restaurant=restaurant,
        outbox_event=outbox,
        order=order,
        channel=NotificationChannel.WHATSAPP,
        event_type=event_type,
        recipient=restaurant.whatsapp_notify_phone,
        status=NotificationStatus.PENDING,
        request_payload=payload,
    )

    outbox_id = str(outbox.id)

    def _enqueue():
        try:
            from apps.notifications.tasks import dispatch_outbox_event

            dispatch_outbox_event.delay(outbox_id)
        except Exception as exc:  # pragma: no cover - beat sweeper recovers if broker unreachable
            logger.warning("Could not immediately enqueue outbox %s: %s", outbox_id, exc)

    transaction.on_commit(_enqueue)
    return outbox
