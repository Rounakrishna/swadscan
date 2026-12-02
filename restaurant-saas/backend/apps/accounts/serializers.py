from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from apps.subscriptions.services import get_synced_subscription
from apps.tenants.models import StaffMembership

from .models import User


class UserMembershipSummarySerializer(serializers.ModelSerializer):
    restaurant_id = serializers.UUIDField(source="restaurant.id", read_only=True)
    restaurant_name = serializers.CharField(source="restaurant.name", read_only=True)
    restaurant_slug = serializers.CharField(source="restaurant.slug", read_only=True)
    currency = serializers.CharField(source="restaurant.currency", read_only=True)
    currency_symbol = serializers.CharField(source="restaurant.currency_symbol", read_only=True)
    subscription_status = serializers.SerializerMethodField()

    class Meta:
        model = StaffMembership
        fields = [
            "id",
            "restaurant_id",
            "restaurant_name",
            "restaurant_slug",
            "currency",
            "currency_symbol",
            "role",
            "is_default",
            "is_active",
            "subscription_status",
        ]

    def get_subscription_status(self, obj: StaffMembership) -> str:
        sub = get_synced_subscription(obj.restaurant)
        return sub.status if sub else "NONE"


class UserProfileSerializer(serializers.ModelSerializer):
    memberships = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "phone",
            "is_platform_admin",
            "is_active",
            "created_at",
            "memberships",
        ]
        read_only_fields = ["id", "email", "is_platform_admin", "is_active", "created_at", "memberships"]

    @extend_schema_field(UserMembershipSummarySerializer(many=True))
    def get_memberships(self, obj: User):
        qs = obj.staff_memberships.select_related("restaurant").filter(
            is_active=True,
            restaurant__is_active=True,
        ).order_by("-is_default", "restaurant__name")
        return UserMembershipSummarySerializer(qs, many=True).data


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate(self, attrs):
        email = attrs["email"].strip().lower()
        password = attrs["password"]
        user = authenticate(request=self.context.get("request"), username=email, password=password)
        if user is None:
            raise AuthenticationFailed("Invalid email or password.")
        if not user.is_active:
            raise AuthenticationFailed("This account is disabled.")
        attrs["user"] = user
        return attrs


class RefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField(required=False, allow_blank=True)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate_old_password(self, value: str):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate_new_password(self, value: str):
        validate_password(value, user=self.context["request"].user)
        return value
