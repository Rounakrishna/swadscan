from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit_log
from apps.subscriptions.quotas import enforce_staff_quota

from .context import resolve_tenant_context
from .mixins import TenantScopedViewSetMixin
from .models import StaffMembership, StaffRole
from .permissions import HasRestaurantMembership, IsRestaurantManager
from .serializers import (
    InviteStaffSerializer,
    RestaurantSettingsSerializer,
    StaffMembershipSerializer,
)
from .services import update_restaurant_branding


class RestaurantSettingsView(APIView):
    permission_classes = [IsAuthenticated, HasRestaurantMembership]

    @extend_schema(responses={200: RestaurantSettingsSerializer})
    def get(self, request):
        tenant, membership = resolve_tenant_context(request)
        data = RestaurantSettingsSerializer(tenant).data
        data["current_role"] = membership.role
        return Response(data)

    @extend_schema(request=RestaurantSettingsSerializer, responses={200: RestaurantSettingsSerializer})
    def patch(self, request):
        tenant, membership = resolve_tenant_context(request)
        if membership.role not in {StaffRole.OWNER, StaffRole.MANAGER}:
            raise PermissionDenied("Only Owners and Managers can update restaurant settings.")
        serializer = RestaurantSettingsSerializer(tenant, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        record_audit_log(
            restaurant=tenant,
            actor=request.user,
            action="restaurant.settings_updated",
            resource_type="Restaurant",
            resource_id=tenant.id,
            metadata={"updated_fields": list(serializer.validated_data.keys())},
            request=request,
        )
        data = serializer.data
        data["current_role"] = membership.role
        return Response(data)


class RestaurantBrandingView(APIView):
    """Upload, replace, or remove persisted restaurant logo and banner assets."""

    permission_classes = [IsAuthenticated, IsRestaurantManager]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(request=OpenApiTypes.OBJECT, responses={200: RestaurantSettingsSerializer})
    def post(self, request):
        tenant, membership = resolve_tenant_context(request)

        logo_file = request.FILES.get("logo")
        banner_file = request.FILES.get("banner") or request.FILES.get("cover")

        # Also support generic single-file upload via kind + file fields
        single_kind = (request.data.get("kind") or "").strip().lower()
        single_file = request.FILES.get("file")
        if single_file is not None:
            if single_kind == "logo":
                logo_file = logo_file or single_file
            elif single_kind in {"banner", "cover"}:
                banner_file = banner_file or single_file
            else:
                raise ValidationError({"kind": "Invalid branding kind. Expected 'logo' or 'banner'."})

        def _is_truthy(val) -> bool:
            return str(val).strip().lower() in {"1", "true", "yes"}

        clear_logo = _is_truthy(request.data.get("clear_logo", False))
        clear_banner = _is_truthy(request.data.get("clear_banner", False))

        if logo_file is None and banner_file is None and not clear_logo and not clear_banner:
            raise ValidationError(
                {"detail": "Please attach a logo or banner image file (PNG, JPG, JPEG, WebP)."}
            )

        changed = update_restaurant_branding(
            tenant,
            logo_file=logo_file,
            banner_file=banner_file,
            clear_logo=clear_logo,
            clear_banner=clear_banner,
        )
        record_audit_log(
            restaurant=tenant,
            actor=request.user,
            action="restaurant.branding_updated",
            resource_type="Restaurant",
            resource_id=tenant.id,
            metadata={"updated_assets": changed},
            request=request,
        )
        data = RestaurantSettingsSerializer(tenant).data
        data["current_role"] = membership.role
        return Response(data, status=status.HTTP_200_OK)

    @extend_schema(responses={200: RestaurantSettingsSerializer})
    def delete(self, request):
        tenant, membership = resolve_tenant_context(request)
        kind = (request.query_params.get("kind") or request.data.get("kind") or "").strip().lower()
        if kind not in {"logo", "banner", "cover", "all"}:
            raise ValidationError({"kind": "Specify kind as 'logo', 'banner', or 'all'."})

        changed = update_restaurant_branding(
            tenant,
            clear_logo=kind in {"logo", "all"},
            clear_banner=kind in {"banner", "cover", "all"},
        )
        record_audit_log(
            restaurant=tenant,
            actor=request.user,
            action="restaurant.branding_removed",
            resource_type="Restaurant",
            resource_id=tenant.id,
            metadata={"removed_assets": changed},
            request=request,
        )
        data = RestaurantSettingsSerializer(tenant).data
        data["current_role"] = membership.role
        return Response(data, status=status.HTTP_200_OK)


class StaffMembershipViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = StaffMembership.objects.select_related("user", "restaurant").all()
    serializer_class = StaffMembershipSerializer
    permission_classes = [IsAuthenticated, IsRestaurantManager]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def create(self, request, *args, **kwargs):
        tenant = self.get_tenant()
        actor_membership = self.get_tenant_membership()
        enforce_staff_quota(tenant)

        invite_serializer = InviteStaffSerializer(data=request.data)
        invite_serializer.is_valid(raise_exception=True)

        requested_role = invite_serializer.validated_data["role"]
        if requested_role == StaffRole.OWNER and actor_membership.role != StaffRole.OWNER:
            raise PermissionDenied("Only an Owner can assign the Owner role.")

        membership = invite_serializer.create_or_attach(
            restaurant=tenant,
            invited_by=request.user,
        )
        record_audit_log(
            restaurant=tenant,
            actor=request.user,
            action="staff.invited",
            resource_type="StaffMembership",
            resource_id=membership.id,
            metadata={"email": membership.user.email, "role": membership.role},
            request=request,
        )
        return Response(
            StaffMembershipSerializer(membership).data,
            status=status.HTTP_201_CREATED,
        )

    def perform_update(self, serializer):
        tenant = self.get_tenant()
        actor_membership = self.get_tenant_membership()
        target: StaffMembership = self.get_object()

        new_role = serializer.validated_data.get("role", target.role)
        new_active = serializer.validated_data.get("is_active", target.is_active)

        if (
            target.role == StaffRole.OWNER or new_role == StaffRole.OWNER
        ) and actor_membership.role != StaffRole.OWNER:
            raise PermissionDenied("Only an Owner can modify Owner memberships.")

        if target.role == StaffRole.OWNER and (new_role != StaffRole.OWNER or not new_active):
            other_owners = (
                StaffMembership.objects.for_tenant(tenant)
                .filter(role=StaffRole.OWNER, is_active=True)
                .exclude(id=target.id)
                .count()
            )
            if other_owners == 0:
                raise ValidationError(
                    {"role": "Cannot remove or deactivate the last active Owner of the restaurant."}
                )

        updated = serializer.save()
        record_audit_log(
            restaurant=tenant,
            actor=self.request.user,
            action="staff.updated",
            resource_type="StaffMembership",
            resource_id=updated.id,
            metadata={"role": updated.role, "is_active": updated.is_active},
            request=self.request,
        )

    def perform_destroy(self, instance: StaffMembership):
        tenant = self.get_tenant()
        actor_membership = self.get_tenant_membership()

        if instance.role == StaffRole.OWNER and actor_membership.role != StaffRole.OWNER:
            raise PermissionDenied("Only an Owner can deactivate another Owner.")

        if instance.role == StaffRole.OWNER and instance.is_active:
            other_owners = (
                StaffMembership.objects.for_tenant(tenant)
                .filter(role=StaffRole.OWNER, is_active=True)
                .exclude(id=instance.id)
                .count()
            )
            if other_owners == 0:
                raise ValidationError(
                    {"detail": "Cannot deactivate the last active Owner of the restaurant."}
                )

        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])
        record_audit_log(
            restaurant=tenant,
            actor=self.request.user,
            action="staff.deactivated",
            resource_type="StaffMembership",
            resource_id=instance.id,
            metadata={"email": instance.user.email},
            request=self.request,
        )
