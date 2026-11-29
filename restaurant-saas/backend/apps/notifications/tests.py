from decimal import Decimal
from unittest.mock import MagicMock, patch

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.menu.models import Category, MenuItem
from apps.notifications.models import NotificationLog, NotificationStatus, OutboxEvent, OutboxStatus
from apps.notifications.tasks import sweep_pending_outbox_events
from apps.orders.services import place_public_order
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class WhatsAppOutboxNotificationTests(APITestCase):
    def setUp(self):
        self.owner1 = User.objects.create_user(email="o1@wa.test", password="Password123!", full_name="O1")
        self.owner2 = User.objects.create_user(email="o2@wa.test", password="Password123!", full_name="O2")

        self.r1 = Restaurant.objects.create(
            name="Saffron",
            slug="saffron-wa",
            whatsapp_enabled=True,
            whatsapp_notify_phone="+15550001111",
        )
        self.r2 = Restaurant.objects.create(name="Other", slug="other-wa")

        StaffMembership.objects.create(restaurant=self.r1, user=self.owner1, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r2, user=self.owner2, role=StaffRole.OWNER, is_default=True)

        self.table = DiningTable.objects.create(restaurant=self.r1, table_number="T-01")
        cat = Category.objects.create(restaurant=self.r1, name="Mains")
        self.item = MenuItem.objects.create(restaurant=self.r1, category=cat, name="Kebab", price=Decimal("14.00"))

    def _place_sample_order(self, idem: str):
        order, _ = place_public_order(
            qr_token=self.table.qr_token,
            validated_payload={
                "customer_name": "Sam",
                "items": [{"menu_item_id": self.item.id, "quantity": 1, "addon_option_ids": []}],
            },
            idempotency_key=idem,
        )
        return order

    def test_missing_credentials_marks_skipped_without_failing_order(self):
        with self.captureOnCommitCallbacks(execute=True):
            order = self._place_sample_order("wa-idem-1")

        log = NotificationLog.objects.get(order=order)
        outbox = OutboxEvent.objects.get(aggregate_id=order.id)
        self.assertEqual(log.status, NotificationStatus.SKIPPED)
        self.assertIn("not configured", log.error_message)
        self.assertEqual(outbox.status, OutboxStatus.DONE)

    @override_settings(
        WHATSAPP_ENABLED=True,
        WHATSAPP_PHONE_NUMBER_ID="123456789",
        WHATSAPP_ACCESS_TOKEN="test-token",
    )
    def test_successful_whatsapp_dispatch_and_retry_flow(self):
        # 1) Simulate transient 503 failure -> retries later
        mock_503 = MagicMock()
        mock_503.status_code = 503
        mock_503.json.return_value = {"error": {"message": "Meta temporary outage"}}

        with patch("apps.notifications.whatsapp.httpx.Client") as mock_client_cls:
            mock_client_cls.return_value.__enter__.return_value.post.return_value = mock_503
            with self.captureOnCommitCallbacks(execute=True):
                order = self._place_sample_order("wa-idem-2")

        log = NotificationLog.objects.get(order=order)
        outbox = OutboxEvent.objects.get(aggregate_id=order.id)
        self.assertEqual(log.status, NotificationStatus.FAILED)
        self.assertEqual(outbox.status, OutboxStatus.PENDING)
        self.assertEqual(outbox.attempts, 1)

        # 2) Sweep after retry window when Meta API recovers
        OutboxEvent.objects.filter(pk=outbox.pk).update(next_retry_at=timezone.now())
        mock_200 = MagicMock()
        mock_200.status_code = 200
        mock_200.json.return_value = {"messages": [{"id": "wamid.HBgLM0001"}]}

        with patch("apps.notifications.whatsapp.httpx.Client") as mock_client_cls:
            mock_client_cls.return_value.__enter__.return_value.post.return_value = mock_200
            swept = sweep_pending_outbox_events()

        self.assertEqual(swept, 1)
        log.refresh_from_db()
        outbox.refresh_from_db()
        self.assertEqual(log.status, NotificationStatus.SENT)
        self.assertEqual(log.provider_message_id, "wamid.HBgLM0001")
        self.assertEqual(outbox.status, OutboxStatus.DONE)

    @override_settings(
        WHATSAPP_ENABLED=True,
        WHATSAPP_PHONE_NUMBER_ID="123456789",
        WHATSAPP_ACCESS_TOKEN="test-token",
    )
    def test_manual_retry_endpoint_and_tenant_isolation(self):
        mock_500 = MagicMock()
        mock_500.status_code = 500
        mock_500.json.return_value = {"error": {"message": "Upstream error"}}

        with patch("apps.notifications.whatsapp.httpx.Client") as mock_client_cls:
            mock_client_cls.return_value.__enter__.return_value.post.return_value = mock_500
            with self.captureOnCommitCallbacks(execute=True):
                order = self._place_sample_order("wa-idem-3")

        log = NotificationLog.objects.get(order=order)

        # Owner2 from another restaurant cannot view or retry r1's log
        self.client.force_authenticate(user=self.owner2)
        self.assertEqual(
            self.client.post(f"/api/v1/notifications/logs/{log.id}/retry/").status_code,
            404,
        )

        # Owner1 retries with mocked 200 response
        self.client.force_authenticate(user=self.owner1)
        mock_200 = MagicMock()
        mock_200.status_code = 200
        mock_200.json.return_value = {"messages": [{"id": "wamid.RETRY_OK"}]}

        with patch("apps.notifications.whatsapp.httpx.Client") as mock_client_cls:
            mock_client_cls.return_value.__enter__.return_value.post.return_value = mock_200
            with self.captureOnCommitCallbacks(execute=True):
                res = self.client.post(f"/api/v1/notifications/logs/{log.id}/retry/")

        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["status"], NotificationStatus.PENDING)
        log.refresh_from_db()
        self.assertEqual(log.status, NotificationStatus.SENT)
        self.assertEqual(log.provider_message_id, "wamid.RETRY_OK")
