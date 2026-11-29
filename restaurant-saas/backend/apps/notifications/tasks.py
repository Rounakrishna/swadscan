from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.subscriptions.models import RestaurantSubscription

from .models import NotificationLog, NotificationStatus, OutboxEvent, OutboxStatus
from .whatsapp import WhatsAppCloudClient


def _process_outbox_event_sync(outbox_event_id: str) -> str:
    """
    Process a single OutboxEvent atomically.
    Returns final status string for testing/observability.
    """
    with transaction.atomic():
        event = (
            OutboxEvent.objects.select_for_update(skip_locked=True)
            .select_related("restaurant")
            .filter(pk=outbox_event_id)
            .first()
        )
        if event is None:
            return "NOT_FOUND"
        if event.status == OutboxStatus.DONE:
            return OutboxStatus.DONE
        if event.attempts >= event.max_attempts and event.status == OutboxStatus.FAILED:
            return OutboxStatus.FAILED

        event.status = OutboxStatus.PROCESSING
        event.attempts += 1
        event.save(update_fields=["status", "attempts", "updated_at"])

        log = (
            NotificationLog.objects.select_for_update()
            .select_related("order")
            .filter(outbox_event=event)
            .order_by("created_at")
            .first()
        )

    restaurant = event.restaurant
    payload = event.payload or {}
    sub = RestaurantSubscription.objects.select_related("plan").filter(restaurant=restaurant).first()
    plan_allows_whatsapp = True if sub is None else sub.plan.whatsapp_notifications_enabled

    if not restaurant.whatsapp_enabled or not plan_allows_whatsapp:
        reason = (
            "WhatsApp notifications are disabled in restaurant settings."
            if not restaurant.whatsapp_enabled
            else "Current subscription plan does not include WhatsApp notifications."
        )
        with transaction.atomic():
            OutboxEvent.objects.filter(pk=event.pk).update(
                status=OutboxStatus.DONE,
                processed_at=timezone.now(),
                last_error=reason,
            )
            if log:
                log.status = NotificationStatus.SKIPPED
                log.attempt_count += 1
                log.error_message = reason
                log.save(update_fields=["status", "attempt_count", "error_message", "updated_at"])
        return NotificationStatus.SKIPPED

    recipient = restaurant.whatsapp_notify_phone
    if event.event_type in {"ORDER_READY", "ORDER_CANCELLED"} and log and log.order and log.order.customer_phone:
        recipient = log.order.customer_phone

    template_name = settings.WHATSAPP_DEFAULT_TEMPLATE_NAME
    client = WhatsAppCloudClient()
    result = client.send_template_message(
        recipient=recipient,
        template_name=template_name,
        order_number=str(payload.get("order_number", "")),
        table_number=str(payload.get("table_number", "")),
        total_amount=str(payload.get("total_amount", "0.00")),
        currency_symbol=str(payload.get("currency_symbol", restaurant.currency_symbol)),
    )

    now = timezone.now()
    with transaction.atomic():
        locked_event = OutboxEvent.objects.select_for_update().get(pk=event.pk)
        if result.status == "SENT":
            locked_event.status = OutboxStatus.DONE
            locked_event.processed_at = now
            locked_event.last_error = ""
            locked_event.save(update_fields=["status", "processed_at", "last_error", "updated_at"])
        elif result.status == "SKIPPED":
            locked_event.status = OutboxStatus.DONE
            locked_event.processed_at = now
            locked_event.last_error = result.error_message
            locked_event.save(update_fields=["status", "processed_at", "last_error", "updated_at"])
        else:
            if result.retryable and locked_event.attempts < locked_event.max_attempts:
                backoff_seconds = 30 * (2 ** max(0, locked_event.attempts - 1))
                locked_event.status = OutboxStatus.PENDING
                locked_event.next_retry_at = now + timedelta(seconds=backoff_seconds)
            else:
                locked_event.status = OutboxStatus.FAILED
            locked_event.last_error = result.error_message
            locked_event.save(update_fields=["status", "next_retry_at", "last_error", "updated_at"])

        if log:
            locked_log = NotificationLog.objects.select_for_update().get(pk=log.pk)
            locked_log.recipient = recipient
            locked_log.template_name = template_name
            locked_log.attempt_count += 1
            if result.request_payload:
                locked_log.request_payload = result.request_payload
            if result.response_payload:
                locked_log.response_payload = result.response_payload
            locked_log.provider_message_id = result.provider_message_id
            locked_log.error_message = result.error_message
            if result.status == "SENT":
                locked_log.status = NotificationStatus.SENT
                locked_log.sent_at = now
            elif result.status == "SKIPPED":
                locked_log.status = NotificationStatus.SKIPPED
            else:
                locked_log.status = NotificationStatus.FAILED
            locked_log.save()

    return result.status


@shared_task(name="apps.notifications.tasks.dispatch_outbox_event")
def dispatch_outbox_event(outbox_event_id: str) -> str:
    return _process_outbox_event_sync(outbox_event_id)


@shared_task(name="apps.notifications.tasks.sweep_pending_outbox_events")
def sweep_pending_outbox_events() -> int:
    now = timezone.now()
    due_ids = list(
        OutboxEvent.objects.filter(status=OutboxStatus.PENDING, next_retry_at__lte=now)
        .order_by("next_retry_at")
        .values_list("id", flat=True)[:50]
    )
    for oid in due_ids:
        _process_outbox_event_sync(str(oid))
    return len(due_ids)
