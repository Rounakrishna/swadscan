from rest_framework import serializers

from .models import NotificationLog


class NotificationLogSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True, default="")
    restaurant_name = serializers.CharField(source="restaurant.name", read_only=True, default="")

    class Meta:
        model = NotificationLog
        fields = [
            "id",
            "restaurant",
            "restaurant_name",
            "order",
            "order_number",
            "channel",
            "event_type",
            "recipient",
            "template_name",
            "provider_message_id",
            "status",
            "attempt_count",
            "error_message",
            "sent_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields
