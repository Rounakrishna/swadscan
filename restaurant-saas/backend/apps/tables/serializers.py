from rest_framework import serializers

from apps.tenants.mixins import TenantScopedSerializerMixin

from .models import DiningTable
from .services import build_menu_qr_url


class DiningTableSerializer(TenantScopedSerializerMixin, serializers.ModelSerializer):
    qr_url = serializers.SerializerMethodField()

    class Meta:
        model = DiningTable
        fields = [
            "id",
            "restaurant",
            "table_number",
            "section",
            "capacity",
            "qr_token",
            "qr_url",
            "qr_rotated_at",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "restaurant",
            "qr_token",
            "qr_url",
            "qr_rotated_at",
            "created_at",
            "updated_at",
        ]

    def get_qr_url(self, obj: DiningTable) -> str:
        return build_menu_qr_url(obj.qr_token)

    def validate_capacity(self, value: int) -> int:
        if value < 1:
            raise serializers.ValidationError("Table capacity must be at least 1.")
        return value
