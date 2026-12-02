from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from .models import BillingCycle, RestaurantSubscription, SubscriptionPlan, SubscriptionStatus

DEFAULT_TRIAL_DAYS = 7

INACTIVE_SUBSCRIPTION_STATUSES = frozenset(
    {
        SubscriptionStatus.EXPIRED,
        SubscriptionStatus.PAST_DUE,
        SubscriptionStatus.CANCELLED,
    }
)


def is_subscription_valid(sub: RestaurantSubscription | None) -> bool:
    """Return True if restaurant has no blocking/expired subscription."""
    if sub is None:
        return True
    return sub.status in {SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING}


def compute_subscription_period(
    plan: SubscriptionPlan,
    billing_cycle: str,
    *,
    now=None,
    status_override: str | None = None,
    period_days_override: int | None = None,
):
    """
    Resolve (status, billing_cycle, period_end, trial_ends_at) for trial,
    monthly, or yearly plan assignments.
    """
    now = now or timezone.now()
    is_trial_plan = plan.trial_days > 0 or billing_cycle == BillingCycle.TRIAL

    if is_trial_plan:
        trial_days = period_days_override or plan.trial_days or DEFAULT_TRIAL_DAYS
        end_at = now + timedelta(days=trial_days)
        resolved_status = status_override or SubscriptionStatus.TRIALING
        return resolved_status, BillingCycle.TRIAL, end_at, end_at

    if period_days_override is not None:
        end_at = now + timedelta(days=period_days_override)
    elif status_override == SubscriptionStatus.TRIALING:
        end_at = now + timedelta(days=DEFAULT_TRIAL_DAYS)
    elif billing_cycle == BillingCycle.YEARLY:
        end_at = now + timedelta(days=365)
    else:
        end_at = now + timedelta(days=30)

    resolved_status = status_override or SubscriptionStatus.ACTIVE
    trial_end = end_at if resolved_status == SubscriptionStatus.TRIALING else None
    return resolved_status, billing_cycle, end_at, trial_end


def sync_subscription_if_needed(
    sub: RestaurantSubscription | None,
    *,
    now=None,
) -> RestaurantSubscription | None:
    """
    Deterministically expire any trial or billing period whose deadline has passed.
    Data (restaurant, QR codes, menu, orders) is preserved untouched.
    """
    if sub is None:
        return None

    now = now or timezone.now()
    next_status: str | None = None

    if sub.status == SubscriptionStatus.TRIALING:
        deadline = sub.trial_ends_at or sub.current_period_end
        if deadline <= now:
            next_status = (
                SubscriptionStatus.CANCELLED
                if sub.cancel_at_period_end
                else SubscriptionStatus.EXPIRED
            )
    elif sub.status == SubscriptionStatus.ACTIVE:
        if sub.current_period_end <= now:
            next_status = (
                SubscriptionStatus.CANCELLED
                if sub.cancel_at_period_end
                else SubscriptionStatus.EXPIRED
            )

    if next_status and next_status != sub.status:
        sub.status = next_status
        sub.save(update_fields=["status", "updated_at"])

    return sub


def sync_all_due_subscriptions(*, now=None) -> int:
    """
    Bulk-expire overdue scheduled cancellations, ended trials, and ended
    monthly/yearly periods. Intended for both periodic Celery sweeps and live admin views.
    """
    now = now or timezone.now()

    expired_cancels = RestaurantSubscription.objects.filter(
        cancel_at_period_end=True,
        current_period_end__lte=now,
        status__in=[SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
    ).update(status=SubscriptionStatus.CANCELLED, updated_at=now)

    expired_trials = RestaurantSubscription.objects.filter(
        status=SubscriptionStatus.TRIALING,
        cancel_at_period_end=False,
    ).filter(
        Q(trial_ends_at__lte=now)
        | Q(trial_ends_at__isnull=True, current_period_end__lte=now)
    ).update(status=SubscriptionStatus.EXPIRED, updated_at=now)

    expired_periods = RestaurantSubscription.objects.filter(
        status=SubscriptionStatus.ACTIVE,
        cancel_at_period_end=False,
        current_period_end__lte=now,
    ).update(status=SubscriptionStatus.EXPIRED, updated_at=now)

    return int(expired_cancels + expired_trials + expired_periods)


def get_synced_subscription(restaurant) -> RestaurantSubscription | None:
    """Load the restaurant subscription with plan and expire it if due."""
    sub = (
        RestaurantSubscription.objects.select_related("plan")
        .filter(restaurant=restaurant)
        .first()
    )
    return sync_subscription_if_needed(sub)
