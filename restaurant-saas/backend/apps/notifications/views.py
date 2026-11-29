from django.conf import settings
from django.db import transaction
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit_log
from apps.subscriptions.models import RestaurantSubscription
from apps.tenants.context import resolve_tenant_context
from apps.tenants.mixins import TenantScopedViewSetMixin
from apps.tenants.permissions import IsPlatformAdmin, IsRestaurantManager

from .models import NotificationLog, NotificationStatus, OutboxEvent, OutboxStatus
from .serializers import NotificationLogSerializer
from .tasks import dispatch_outbox_event
from .whatsapp import is_whatsapp_globally_configured


class NotificationLogViewSet(TenantScopedViewSetMixin, viewsets.ReadOnlyModelViewSet):
    queryset = NotificationLog.objects.select_related("restaurant", "order", "outbox_event").all()
    serializer_class = NotificationLogSerializer
    permission_classes = [IsAuthenticated, IsRestaurantManager]
    filterset_fields = ["status", "event_type", "channel"]
    search_fields = ["recipient", "order__order_number", "error_message", "provider_message_id"]

    @action(detail=True, methods=["post"], url_path="retry")
    def retry(self, request, pk=None):
        log = self.get_object()
        if log.status not in {NotificationStatus.FAILED, NotificationStatus.SKIPPED}:
            raise ValidationError(
                {"status": f"Only FAILED or SKIPPED notifications can be retried (current: {log.status})."}
            )

        tenant = self.get_tenant()
        with transaction.atomic():
            if log.outbox_event_id:
                outbox = OutboxEvent.objects.select_for_update().get(pk=log.outbox_event_id)
                outbox.status = OutboxStatus.PENDING
                outbox.attempts = 0
                outbox.next_retry_at = timezone.now()
                outbox.last_error = ""
                outbox.save(update_fields=["status", "attempts", "next_retry_at", "last_error", "updated_at"])
            else:
                outbox = OutboxEvent.objects.create(
                    restaurant=tenant,
                    event_type=log.event_type,
                    aggregate_type="Order",
                    aggregate_id=log.order_id or log.id,
                    payload=log.request_payload or {},
                )
                log.outbox_event = outbox

            log.status = NotificationStatus.PENDING
            log.error_message = ""
            log.save(update_fields=["outbox_event", "status", "error_message", "updated_at"])

            record_audit_log(
                restaurant=tenant,
                actor=request.user,
                action="notification.retried",
                resource_type="NotificationLog",
                resource_id=log.id,
                metadata={"event_type": log.event_type},
                request=request,
            )

            outbox_id = str(outbox.id)
            transaction.on_commit(lambda: dispatch_outbox_event.delay(outbox_id))

        log.refresh_from_db()
        return Response(NotificationLogSerializer(log).data, status=status.HTTP_200_OK)


class NotificationConfigStatusView(APIView):
    permission_classes = [IsAuthenticated, IsRestaurantManager]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        tenant, _ = resolve_tenant_context(request)
        sub = RestaurantSubscription.objects.select_related("plan").filter(restaurant=tenant).first()
        plan_allows = True if sub is None else sub.plan.whatsapp_notifications_enabled
        return Response(
            {
                "whatsapp_globally_configured": is_whatsapp_globally_configured(),
                "api_version": settings.WHATSAPP_API_VERSION,
                "default_template_name": settings.WHATSAPP_DEFAULT_TEMPLATE_NAME,
                "restaurant_whatsapp_enabled": tenant.whatsapp_enabled,
                "restaurant_notify_phone": tenant.whatsapp_notify_phone,
                "subscription_allows_whatsapp": plan_allows,
            }
        )


class PlatformNotificationLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = NotificationLog.objects.select_related("restaurant", "order").all()
    serializer_class = NotificationLogSerializer
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    filterset_fields = ["restaurant", "status", "event_type"]
    search_fields = ["restaurant__name", "recipient", "error_message"]
