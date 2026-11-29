from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    restaurant_name = serializers.CharField(source="restaurant.name", read_only=True, default="")
    restaurant_slug = serializers.CharField(source="restaurant.slug", read_only=True, default="")

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "restaurant",
            "restaurant_name",
            "restaurant_slug",
            "actor",
            "actor_email_snapshot",
            "action",
            "resource_type",
            "resource_id",
            "metadata",
            "ip_address",
            "created_at",
        ]
        read_only_fields = fields
