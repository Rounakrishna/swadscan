from celery import shared_task
from django.utils import timezone

from .models import RestaurantSubscription, SubscriptionStatus


@shared_task(name="apps.subscriptions.tasks.sync_subscription_statuses")
def sync_subscription_statuses() -> int:
    now = timezone.now()
    expired_cancels = RestaurantSubscription.objects.filter(
        cancel_at_period_end=True,
        current_period_end__lte=now,
        status__in=[SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
    ).update(status=SubscriptionStatus.CANCELLED)

    expired_trials = RestaurantSubscription.objects.filter(
        status=SubscriptionStatus.TRIALING,
        trial_ends_at__isnull=False,
        trial_ends_at__lte=now,
    ).update(status=SubscriptionStatus.PAST_DUE)

    return int(expired_cancels + expired_trials)
