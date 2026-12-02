from rest_framework.exceptions import PermissionDenied

from apps.menu.models import MenuItem
from apps.subscriptions.services import (
    INACTIVE_SUBSCRIPTION_STATUSES,
    get_synced_subscription,
)
from apps.tables.models import DiningTable
from apps.tenants.models import StaffMembership


def get_active_subscription(restaurant):
    return get_synced_subscription(restaurant)


def _require_valid_subscription(restaurant):
    sub = get_synced_subscription(restaurant)
    if sub is not None and sub.status in INACTIVE_SUBSCRIPTION_STATUSES:
        raise PermissionDenied(
            "This restaurant's 7-day trial or subscription period has ended. "
            "Your data and QR codes remain saved — renew a plan to restore this action."
        )
    return sub


def ensure_subscription_allows_ordering(restaurant) -> None:
    _require_valid_subscription(restaurant)


def enforce_table_quota(restaurant) -> None:
    sub = _require_valid_subscription(restaurant)
    if sub is None:
        return
    current_count = DiningTable.objects.for_tenant(restaurant).count()
    if current_count >= sub.plan.max_tables:
        raise PermissionDenied(
            f"Table limit reached ({current_count}/{sub.plan.max_tables}) for the {sub.plan.name} plan."
        )


def enforce_menu_item_quota(restaurant) -> None:
    sub = _require_valid_subscription(restaurant)
    if sub is None:
        return
    current_count = MenuItem.objects.for_tenant(restaurant).count()
    if current_count >= sub.plan.max_menu_items:
        raise PermissionDenied(
            f"Menu item limit reached ({current_count}/{sub.plan.max_menu_items}) for the {sub.plan.name} plan."
        )


def enforce_staff_quota(restaurant) -> None:
    sub = _require_valid_subscription(restaurant)
    if sub is None:
        return
    current_count = StaffMembership.objects.for_tenant(restaurant).filter(is_active=True).count()
    if current_count >= sub.plan.max_staff:
        raise PermissionDenied(
            f"Staff limit reached ({current_count}/{sub.plan.max_staff}) for the {sub.plan.name} plan."
        )
