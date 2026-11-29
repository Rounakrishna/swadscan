from rest_framework.permissions import BasePermission

from .context import resolve_tenant_context
from .models import StaffRole


class IsPlatformAdmin(BasePermission):
    message = "SaaS Super Admin privileges are required."

    def has_permission(self, request, view):
        user = getattr(request, "user", None)
        return bool(user and user.is_authenticated and user.is_platform_admin)


class HasRestaurantMembership(BasePermission):
    message = "Active restaurant staff membership is required."

    def has_permission(self, request, view):
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        resolve_tenant_context(request)
        return True


def require_roles(*roles: str):
    """Build a DRF permission class allowing only specified restaurant staff roles."""

    class RolePermission(BasePermission):
        message = f"Requires one of the following restaurant roles: {', '.join(roles)}."

        def has_permission(self, request, view):
            user = getattr(request, "user", None)
            if not user or not user.is_authenticated:
                return False
            _, membership = resolve_tenant_context(request)
            return membership.role in roles

    RolePermission.__name__ = f"HasRole_{'_'.join(roles)}"
    return RolePermission


IsRestaurantOwner = require_roles(StaffRole.OWNER)
IsRestaurantManager = require_roles(StaffRole.OWNER, StaffRole.MANAGER)
IsKitchenOrManagement = require_roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
IsOrderStaff = require_roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN, StaffRole.WAITER)
