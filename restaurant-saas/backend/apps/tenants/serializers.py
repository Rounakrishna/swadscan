from django.db import transaction
from rest_framework import serializers

from apps.accounts.models import User

from .mixins import TenantScopedSerializerMixin
from .models import Restaurant, StaffMembership, StaffRole


class RestaurantSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = Restaurant
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "cuisine_type",
            "logo_url",
            "cover_image_url",
            "primary_color",
            "currency",
            "currency_symbol",
            "tax_rate_percent",
            "service_charge_percent",
            "phone",
            "email",
            "address",
            "timezone",
            "whatsapp_enabled",
            "whatsapp_notify_phone",
            "is_active",
            "accepting_orders",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "slug", "is_active", "created_at", "updated_at"]

    def to_representation(self, instance: Restaurant):
        data = super().to_representation(instance)
        data["logo_url"] = instance.get_logo_url()
        data["cover_image_url"] = instance.get_cover_image_url()
        return data


class StaffMembershipSerializer(TenantScopedSerializerMixin, serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    phone = serializers.CharField(source="user.phone", read_only=True)

    class Meta:
        model = StaffMembership
        fields = [
            "id",
            "restaurant",
            "user",
            "email",
            "full_name",
            "phone",
            "role",
            "is_active",
            "is_default",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "restaurant", "user", "created_at", "updated_at"]


class InviteStaffSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    role = serializers.ChoiceField(choices=StaffRole.choices)
    password = serializers.CharField(
        write_only=True, required=False, min_length=8, default="StaffPass123!"
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    @transaction.atomic
    def create_or_attach(self, *, restaurant: Restaurant, invited_by: User) -> StaffMembership:
        email = self.validated_data["email"]
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "full_name": self.validated_data["full_name"],
                "phone": self.validated_data["phone"],
            },
        )
        if created:
            user.set_password(self.validated_data["password"])
            user.save(update_fields=["password"])

        existing = StaffMembership.objects.filter(restaurant=restaurant, user=user).first()
        if existing is not None:
            if existing.is_active:
                raise serializers.ValidationError(
                    {"email": "This user already has an active staff membership in this restaurant."}
                )
            existing.role = self.validated_data["role"]
            existing.is_active = True
            existing.invited_by = invited_by
            existing.save(update_fields=["role", "is_active", "invited_by", "updated_at"])
            return existing

        has_default = StaffMembership.objects.filter(user=user, is_default=True).exists()
        return StaffMembership.objects.create(
            restaurant=restaurant,
            user=user,
            role=self.validated_data["role"],
            is_default=not has_default,
            invited_by=invited_by,
        )
