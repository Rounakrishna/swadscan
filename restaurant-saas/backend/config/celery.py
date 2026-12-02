import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

app = Celery("restaurant_saas")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

app.conf.beat_schedule = {
    "sweep-pending-outbox-events": {
        "task": "apps.notifications.tasks.sweep_pending_outbox_events",
        "schedule": 30.0,
    },
    "sync-expired-subscriptions": {
        "task": "apps.subscriptions.tasks.sync_subscription_statuses",
        "schedule": 300.0,
    },
}
