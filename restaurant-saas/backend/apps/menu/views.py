from django.db.models import Count, Prefetch
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.audit.services import record_audit_log
from apps.subscriptions.quotas import enforce_menu_item_quota
from apps.tenants.mixins import TenantScopedViewSetMixin
from apps.tenants.permissions import (
    HasRestaurantMembership,
    IsKitchenOrManagement,
    IsRestaurantManager,
)

from .models import AddonGroup, AddonOption, Category, MenuItem
from .serializers import (
    AddonGroupSerializer,
    AddonOptionSerializer,
    CategorySerializer,
    MenuItemSerializer,
)


class CategoryViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = Category.objects.annotate(items_count=Count("items")).all()
    serializer_class = CategorySerializer
    search_fields = ["name", "description"]
    filterset_fields = ["is_active"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated(), HasRestaurantMembership()]
        return [IsAuthenticated(), IsRestaurantManager()]

    def perform_create(self, serializer):
        category = serializer.save(restaurant=self.get_tenant())
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="menu.category_created",
            resource_type="Category",
            resource_id=category.id,
            metadata={"name": category.name},
            request=self.request,
        )

    def perform_update(self, serializer):
        category = serializer.save()
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="menu.category_updated",
            resource_type="Category",
            resource_id=category.id,
            metadata={"name": category.name, "is_active": category.is_active},
            request=self.request,
        )

    def perform_destroy(self, instance):
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="menu.category_deleted",
            resource_type="Category",
            resource_id=instance.id,
            metadata={"name": instance.name},
            request=self.request,
        )
        instance.delete()


class MenuItemViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = (
        MenuItem.objects.select_related("category")
        .prefetch_related(
            Prefetch(
                "addon_groups",
                queryset=AddonGroup.objects.prefetch_related("options").order_by("sort_order", "name"),
            )
        )
        .all()
    )
    serializer_class = MenuItemSerializer
    filterset_fields = ["category", "dietary_type", "is_available", "is_gluten_free", "is_spicy"]
    search_fields = ["name", "description", "category__name"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated(), HasRestaurantMembership()]
        if self.action == "toggle_availability":
            return [IsAuthenticated(), IsKitchenOrManagement()]
        return [IsAuthenticated(), IsRestaurantManager()]

    def perform_create(self, serializer):
        tenant = self.get_tenant()
        enforce_menu_item_quota(tenant)
        item = serializer.save(restaurant=tenant)
        record_audit_log(
            restaurant=tenant,
            actor=self.request.user,
            action="menu.item_created",
            resource_type="MenuItem",
            resource_id=item.id,
            metadata={"name": item.name, "price": str(item.price)},
            request=self.request,
        )

    def perform_update(self, serializer):
        old_price = serializer.instance.price
        item = serializer.save()
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="menu.item_updated",
            resource_type="MenuItem",
            resource_id=item.id,
            metadata={
                "name": item.name,
                "old_price": str(old_price),
                "new_price": str(item.price),
                "is_available": item.is_available,
            },
            request=self.request,
        )

    def perform_destroy(self, instance):
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=self.request.user,
            action="menu.item_deleted",
            resource_type="MenuItem",
            resource_id=instance.id,
            metadata={"name": instance.name},
            request=self.request,
        )
        instance.delete()

    @action(detail=True, methods=["post"], url_path="toggle-availability")
    def toggle_availability(self, request, pk=None):
        item = self.get_object()
        item.is_available = not item.is_available
        item.save(update_fields=["is_available", "updated_at"])
        record_audit_log(
            restaurant=self.get_tenant(),
            actor=request.user,
            action="menu.item_availability_toggled",
            resource_type="MenuItem",
            resource_id=item.id,
            metadata={"name": item.name, "is_available": item.is_available},
            request=request,
        )
        return Response(MenuItemSerializer(item).data)


class AddonGroupViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = AddonGroup.objects.select_related("menu_item").prefetch_related("options").all()
    serializer_class = AddonGroupSerializer
    filterset_fields = ["menu_item", "selection_type", "is_required"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated(), HasRestaurantMembership()]
        return [IsAuthenticated(), IsRestaurantManager()]


class AddonOptionViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = AddonOption.objects.select_related("group").all()
    serializer_class = AddonOptionSerializer
    filterset_fields = ["group", "is_available"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated(), HasRestaurantMembership()]
        return [IsAuthenticated(), IsRestaurantManager()]
