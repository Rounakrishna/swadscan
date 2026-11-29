from rest_framework import serializers

from .models import Order, OrderItem, OrderItemAddon, OrderStatus


class OrderItemAddonSnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItemAddon
        fields = [
            "id",
            "addon_option",
            "group_name_snapshot",
            "addon_name_snapshot",
            "price_delta_snapshot",
        ]
        read_only_fields = fields


class OrderItemSnapshotSerializer(serializers.ModelSerializer):
    addons = OrderItemAddonSnapshotSerializer(many=True, read_only=True)

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "menu_item",
            "item_name_snapshot",
            "unit_price_snapshot",
            "addons_unit_total",
            "quantity",
            "line_total",
            "notes",
            "addons",
        ]
        read_only_fields = fields


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSnapshotSerializer(many=True, read_only=True)
    table_number = serializers.CharField(source="table.table_number", read_only=True)
    table_section = serializers.CharField(source="table.section", read_only=True)
    restaurant_name = serializers.CharField(source="restaurant.name", read_only=True)
    currency_symbol = serializers.CharField(source="restaurant.currency_symbol", read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "restaurant",
            "restaurant_name",
            "table",
            "table_number",
            "table_section",
            "order_number",
            "public_token",
            "status",
            "customer_name",
            "customer_phone",
            "special_instructions",
            "currency_snapshot",
            "currency_symbol",
            "tax_rate_snapshot",
            "service_charge_rate_snapshot",
            "subtotal_amount",
            "tax_amount",
            "service_charge_amount",
            "total_amount",
            "confirmed_at",
            "preparing_at",
            "ready_at",
            "served_at",
            "cancelled_at",
            "cancellation_reason",
            "handled_by",
            "items",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class PublicOrderItemInputSerializer(serializers.Serializer):
    menu_item_id = serializers.UUIDField()
    quantity = serializers.IntegerField(min_value=1, max_value=99)
    addon_option_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        default=list,
    )
    notes = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if hasattr(self, "initial_data") and isinstance(self.initial_data, dict):
            forbidden = {"price", "unit_price", "line_total", "restaurant", "restaurant_id"}
            tampered = forbidden.intersection(self.initial_data.keys())
            if tampered:
                raise serializers.ValidationError(
                    f"Client-supplied fields are forbidden: {', '.join(sorted(tampered))}"
                )
        return attrs


class PublicOrderCreateSerializer(serializers.Serializer):
    customer_name = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    customer_phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    special_instructions = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    idempotency_key = serializers.CharField(max_length=128, required=False, allow_blank=True, default="")
    items = PublicOrderItemInputSerializer(many=True, min_length=1)

    def validate(self, attrs):
        if hasattr(self, "initial_data") and isinstance(self.initial_data, dict):
            forbidden = {
                "restaurant",
                "restaurant_id",
                "subtotal",
                "subtotal_amount",
                "tax_amount",
                "service_charge_amount",
                "total",
                "total_amount",
                "status",
            }
            tampered = forbidden.intersection(self.initial_data.keys())
            if tampered:
                raise serializers.ValidationError(
                    f"Client-supplied pricing or tenant fields are forbidden: {', '.join(sorted(tampered))}"
                )
        return attrs


class OrderStatusTransitionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=OrderStatus.choices)
    cancellation_reason = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default=""
    )
