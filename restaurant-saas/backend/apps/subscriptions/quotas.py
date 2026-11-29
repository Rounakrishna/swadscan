from rest_framework.exceptions import PermissionDenied

from apps.menu.models import MenuItem
from apps.subscriptions.models import RestaurantSubscription, SubscriptionStatus
from apps.tables.models import DiningTable
from apps.tenants.models import StaffMembership


def get_active_subscription(restaurant):
    return (
        RestaurantSubscription.objects.select_related("plan")
        .filter(restaurant=restaurant)
        .first()
    )


def ensure_subscription_allows_ordering(restaurant) -> None:
    sub = get_active_subscription(restaurant)
    if sub is None:
        return
    if sub.status in {SubscriptionStatus.CANCELLED, SubscriptionStatus.PAST_DUE}:
        raise PermissionDenied("This restaurant's subscription is currently inactive.")


def enforce_table_quota(restaurant) -> None:
    sub = get_active_subscription(restaurant)
    if sub is None:
        return
    current_count = DiningTable.objects.for_tenant(restaurant).count()
    if current_count >= sub.plan.max_tables:
        raise PermissionDenied(
            f"Table limit reached ({current_count}/{sub.plan.max_tables}) for the {sub.plan.name} plan."
        )


def enforce_menu_item_quota(restaurant) -> None:
    sub = get_active_subscription(restaurant)
    if sub is None:
        return
    current_count = MenuItem.objects.for_tenant(restaurant).count()
    if current_count >= sub.plan.max_menu_items:
        raise PermissionDenied(
            f"Menu item limit reached ({current_count}/{sub.plan.max_menu_items}) for the {sub.plan.name} plan."
        )


def enforce_staff_quota(restaurant) -> None:
    sub = get_active_subscription(restaurant)
    if sub is None:
        return
    current_count = StaffMembership.objects.for_tenant(restaurant).filter(is_active=True).count()
    if current_count >= sub.plan.max_staff:
        raise PermissionDenied(
            f"Staff limit reached ({current_count}/{sub.plan.max_staff}) for the {sub.plan.name} plan."
        )
