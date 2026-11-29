import os

from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

app = Celery("restaurant_saas")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

app.conf.beat_schedule = {
    "sweep-pending-outbox-events": {
        "task": "apps.notifications.tasks.sweep_pending_outbox_events",
        "schedule": 30.0,
    },
    "check-expired-trials-daily": {
        "task": "apps.subscriptions.tasks.sync_subscription_statuses",
        "schedule": crontab(minute=0, hour=1),
    },
}
