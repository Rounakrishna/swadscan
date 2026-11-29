from rest_framework import serializers

from apps.tenants.mixins import TenantScopedSerializerMixin

from .models import AddonGroup, AddonOption, Category, MenuItem, SelectionType


class AddonOptionSerializer(TenantScopedSerializerMixin, serializers.ModelSerializer):
    class Meta:
        model = AddonOption
        fields = [
            "id",
            "restaurant",
            "group",
            "name",
            "price_delta",
            "is_available",
            "sort_order",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "restaurant", "created_at", "updated_at"]

    def validate_group(self, group: AddonGroup):
        tenant = self.context.get("restaurant")
        if tenant is not None and group.restaurant_id != tenant.id:
            raise serializers.ValidationError("Addon group does not belong to your restaurant.")
        return group


class AddonGroupSerializer(TenantScopedSerializerMixin, serializers.ModelSerializer):
    options = AddonOptionSerializer(many=True, read_only=True)

    class Meta:
        model = AddonGroup
        fields = [
            "id",
            "restaurant",
            "menu_item",
            "name",
            "selection_type",
            "is_required",
            "min_select",
            "max_select",
            "sort_order",
            "options",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "restaurant", "options", "created_at", "updated_at"]

    def validate_menu_item(self, menu_item: MenuItem):
        tenant = self.context.get("restaurant")
        if tenant is not None and menu_item.restaurant_id != tenant.id:
            raise serializers.ValidationError("Menu item does not belong to your restaurant.")
        return menu_item

    def validate(self, attrs):
        attrs = super().validate(attrs)
        selection_type = attrs.get(
            "selection_type",
            getattr(self.instance, "selection_type", SelectionType.SINGLE),
        )
        is_required = attrs.get(
            "is_required",
            getattr(self.instance, "is_required", False),
        )
        min_select = attrs.get("min_select", getattr(self.instance, "min_select", 0))
        max_select = attrs.get("max_select", getattr(self.instance, "max_select", 1))

        if max_select < 1:
            raise serializers.ValidationError({"max_select": "max_select must be at least 1."})
        if min_select > max_select:
            raise serializers.ValidationError({"min_select": "min_select cannot exceed max_select."})
        if is_required and min_select < 1:
            raise serializers.ValidationError(
                {"min_select": "Required addon groups must have min_select >= 1."}
            )
        if selection_type == SelectionType.SINGLE and max_select != 1:
            raise serializers.ValidationError(
                {"max_select": "Single choice addon groups must have max_select equal to 1."}
            )
        return attrs


class MenuItemSerializer(TenantScopedSerializerMixin, serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    addon_groups = AddonGroupSerializer(many=True, read_only=True)

    class Meta:
        model = MenuItem
        fields = [
            "id",
            "restaurant",
            "category",
            "category_name",
            "name",
            "description",
            "price",
            "image_url",
            "dietary_type",
            "is_gluten_free",
            "is_spicy",
            "prep_time_minutes",
            "is_available",
            "sort_order",
            "addon_groups",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "restaurant", "category_name", "addon_groups", "created_at", "updated_at"]

    def validate_category(self, category: Category):
        tenant = self.context.get("restaurant")
        if tenant is not None and category.restaurant_id != tenant.id:
            raise serializers.ValidationError("Category does not belong to your restaurant.")
        return category

    def validate_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return value

    def validate_prep_time_minutes(self, value):
        if value < 1:
            raise serializers.ValidationError("Prep time must be at least 1 minute.")
        return value


class CategorySerializer(TenantScopedSerializerMixin, serializers.ModelSerializer):
    items_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = [
            "id",
            "restaurant",
            "name",
            "description",
            "sort_order",
            "is_active",
            "items_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "restaurant", "items_count", "created_at", "updated_at"]


class PublicMenuCategorySerializer(serializers.ModelSerializer):
    items = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ["id", "name", "description", "sort_order", "items"]

    def get_items(self, obj: Category):
        items = obj.items.all().order_by("sort_order", "name")
        return MenuItemSerializer(items, many=True).data
