from celery import shared_task

from .services import sync_all_due_subscriptions


@shared_task(name="apps.subscriptions.tasks.sync_subscription_statuses")
def sync_subscription_statuses() -> int:
    return sync_all_due_subscriptions()
