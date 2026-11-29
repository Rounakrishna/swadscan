from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated

from .context import resolve_tenant_context
from .permissions import HasRestaurantMembership


class TenantScopedViewSetMixin:
    """Enforces server-side tenant filtering and injection across all viewsets."""

    permission_classes = [IsAuthenticated, HasRestaurantMembership]

    def get_tenant(self):
        tenant, _ = resolve_tenant_context(self.request)
        return tenant

    def get_tenant_membership(self):
        _, membership = resolve_tenant_context(self.request)
        return membership

    def get_queryset(self):
        base_qs = super().get_queryset()
        return base_qs.for_tenant(self.get_tenant())

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if getattr(self.request, "user", None) and self.request.user.is_authenticated:
            try:
                context["restaurant"] = self.get_tenant()
            except Exception:
                pass
        return context

    def perform_create(self, serializer):
        serializer.save(restaurant=self.get_tenant())


class TenantScopedSerializerMixin:
    """Rejects cross-tenant restaurant ID tampering on serializer payloads."""

    def validate(self, attrs):
        attrs = super().validate(attrs)
        tenant = self.context.get("restaurant")
        if tenant is not None and hasattr(self, "initial_data") and isinstance(self.initial_data, dict):
            supplied = self.initial_data.get("restaurant") or self.initial_data.get("restaurant_id")
            if supplied is not None and str(supplied) != str(tenant.id):
                raise ValidationError(
                    {"restaurant": "Client-supplied restaurant ID does not match active tenant."}
                )
        return attrs
