from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from rest_framework.exceptions import PermissionDenied

from apps.tenants.models import StaffMembership


def resolve_tenant_context(request):
    """
    Resolve active restaurant and StaffMembership strictly from server-side DB records.
    Never trusts client-supplied restaurant IDs without verifying active membership.
    """
    if hasattr(request, "_cached_tenant_membership"):
        return request._cached_tenant_membership

    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        raise PermissionDenied("Authentication is required to access restaurant resources.")

    requested_restaurant_id = request.headers.get("X-Restaurant-Id", "").strip()
    memberships = StaffMembership.objects.select_related("restaurant").filter(
        user=user,
        is_active=True,
        restaurant__is_active=True,
    )

    membership = None
    if requested_restaurant_id:
        try:
            membership = memberships.filter(restaurant_id=requested_restaurant_id).first()
        except (ValueError, DjangoPermissionDenied):
            membership = None
        if membership is None:
            raise PermissionDenied("You do not have active access to the requested restaurant.")
    else:
        membership = memberships.order_by("-is_default", "created_at").first()
        if membership is None:
            raise PermissionDenied("No active restaurant membership is assigned to this account.")

    request.tenant = membership.restaurant
    request.tenant_membership = membership
    request._cached_tenant_membership = (membership.restaurant, membership)
    return request._cached_tenant_membership
