from decimal import Decimal

from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.menu.models import AddonGroup, AddonOption, Category, MenuItem, SelectionType
from apps.notifications.models import NotificationLog, OutboxEvent
from apps.orders.models import Order, OrderStatus
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class OrderLifecycleAndPricingTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(email="o@ord.test", password="Password123!", full_name="Owner")
        self.waiter = User.objects.create_user(email="w@ord.test", password="Password123!", full_name="Waiter")
        self.kitchen = User.objects.create_user(email="k@ord.test", password="Password123!", full_name="Kitchen")
        self.other_owner = User.objects.create_user(email="o2@ord.test", password="Password123!", full_name="Other")

        self.r1 = Restaurant.objects.create(
            name="Ember",
            slug="ember",
            tax_rate_percent=Decimal("10.00"),
            service_charge_percent=Decimal("5.00"),
            whatsapp_notify_phone="+15551234567",
        )
        self.r2 = Restaurant.objects.create(name="Other", slug="other-r")

        StaffMembership.objects.create(restaurant=self.r1, user=self.owner, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.waiter, role=StaffRole.WAITER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.kitchen, role=StaffRole.KITCHEN, is_default=True)
        StaffMembership.objects.create(restaurant=self.r2, user=self.other_owner, role=StaffRole.OWNER, is_default=True)

        self.table = DiningTable.objects.create(restaurant=self.r1, table_number="T-01")
        self.cat1 = Category.objects.create(restaurant=self.r1, name="Mains")
        self.cat2 = Category.objects.create(restaurant=self.r2, name="Other Mains")

        self.item1 = MenuItem.objects.create(
            restaurant=self.r1,
            category=self.cat1,
            name="Woodfire Pizza",
            price=Decimal("20.00"),
        )
        self.other_item = MenuItem.objects.create(
            restaurant=self.r2,
            category=self.cat2,
            name="Other Dish",
            price=Decimal("15.00"),
        )

        self.size_group = AddonGroup.objects.create(
            restaurant=self.r1,
            menu_item=self.item1,
            name="Crust",
            selection_type=SelectionType.SINGLE,
            is_required=True,
            min_select=1,
            max_select=1,
        )
        self.opt_sourdough = AddonOption.objects.create(
            restaurant=self.r1,
            group=self.size_group,
            name="Sourdough",
            price_delta=Decimal("2.50"),
        )

    def test_public_order_pricing_snapshots_idempotency_and_outbox(self):
        payload = {
            "customer_name": "Alex",
            "special_instructions": "Crispy crust",
            "items": [
                {
                    "menu_item_id": str(self.item1.id),
                    "quantity": 2,
                    "addon_option_ids": [str(self.opt_sourdough.id)],
                }
            ],
        }
        res = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="idem-order-001",
        )
        self.assertEqual(res.status_code, 201)
        self.assertFalse(res.data["idempotent_replay"])
        order_data = res.data["order"]
        # (20.00 + 2.50) * 2 = 45.00; tax 10% = 4.50; service 5% = 2.25; total = 51.75
        self.assertEqual(order_data["subtotal_amount"], "45.00")
        self.assertEqual(order_data["tax_amount"], "4.50")
        self.assertEqual(order_data["service_charge_amount"], "2.25")
        self.assertEqual(order_data["total_amount"], "51.75")
        self.assertEqual(OutboxEvent.objects.for_tenant(self.r1).count(), 1)
        self.assertEqual(NotificationLog.objects.for_tenant(self.r1).count(), 1)

        # Idempotent replay returns 200 with same order and no duplicate outbox
        replay = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="idem-order-001",
        )
        self.assertEqual(replay.status_code, 200)
        self.assertTrue(replay.data["idempotent_replay"])
        self.assertEqual(replay.data["order"]["id"], order_data["id"])
        self.assertEqual(Order.objects.for_tenant(self.r1).count(), 1)
        self.assertEqual(OutboxEvent.objects.for_tenant(self.r1).count(), 1)

        # Same idempotency key with different payload returns 409 Conflict
        conflict_payload = {
            **payload,
            "items": [
                {
                    "menu_item_id": str(self.item1.id),
                    "quantity": 3,
                    "addon_option_ids": [str(self.opt_sourdough.id)],
                }
            ],
        }
        conflict = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            conflict_payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="idem-order-001",
        )
        self.assertEqual(conflict.status_code, 409)

        # Mutating menu price does NOT alter stored order snapshots
        self.item1.price = Decimal("99.00")
        self.item1.save()
        track = self.client.get(f"/api/v1/public/orders/{order_data['public_token']}/")
        self.assertEqual(track.status_code, 200)
        self.assertEqual(track.data["items"][0]["unit_price_snapshot"], "20.00")
        self.assertEqual(track.data["total_amount"], "51.75")

    def test_tampering_and_addon_validation_rejected(self):
        # Client-supplied price / restaurant rejected
        tamper = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            {
                "total_amount": "0.01",
                "items": [
                    {
                        "menu_item_id": str(self.item1.id),
                        "quantity": 1,
                        "addon_option_ids": [str(self.opt_sourdough.id)],
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(tamper.status_code, 400)

        # Missing required addon rejected
        missing_addon = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            {"items": [{"menu_item_id": str(self.item1.id), "quantity": 1}]},
            format="json",
        )
        self.assertEqual(missing_addon.status_code, 400)

        # Cross-tenant menu item rejected
        cross_item = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            {"items": [{"menu_item_id": str(self.other_item.id), "quantity": 1}]},
            format="json",
        )
        self.assertEqual(cross_item.status_code, 400)

    def test_order_state_machine_rbac_and_tenant_isolation(self):
        res = self.client.post(
            f"/api/v1/public/menu/{self.table.qr_token}/orders/",
            {
                "items": [
                    {
                        "menu_item_id": str(self.item1.id),
                        "quantity": 1,
                        "addon_option_ids": [str(self.opt_sourdough.id)],
                    }
                ]
            },
            format="json",
        )
        order_id = res.data["order"]["id"]

        # Other restaurant owner cannot view or transition r1's order
        self.client.force_authenticate(user=self.other_owner)
        self.assertEqual(self.client.get(f"/api/v1/orders/{order_id}/").status_code, 404)

        # Kitchen cannot CONFIRMED (waiter/manager)
        self.client.force_authenticate(user=self.kitchen)
        self.assertEqual(
            self.client.post(
                f"/api/v1/orders/{order_id}/transition/",
                {"status": OrderStatus.CONFIRMED},
                format="json",
            ).status_code,
            403,
        )

        # Waiter confirms order
        self.client.force_authenticate(user=self.waiter)
        confirm = self.client.post(
            f"/api/v1/orders/{order_id}/transition/",
            {"status": OrderStatus.CONFIRMED},
            format="json",
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.data["status"], OrderStatus.CONFIRMED)

        # Kitchen marks PREPARING -> READY
        self.client.force_authenticate(user=self.kitchen)
        prep = self.client.post(
            f"/api/v1/orders/{order_id}/transition/",
            {"status": OrderStatus.PREPARING},
            format="json",
        )
        self.assertEqual(prep.status_code, 200)
        ready = self.client.post(
            f"/api/v1/orders/{order_id}/transition/",
            {"status": OrderStatus.READY},
            format="json",
        )
        self.assertEqual(ready.status_code, 200)

        # Waiter marks SERVED
        self.client.force_authenticate(user=self.waiter)
        served = self.client.post(
            f"/api/v1/orders/{order_id}/transition/",
            {"status": OrderStatus.SERVED},
            format="json",
        )
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served.data["status"], OrderStatus.SERVED)

        # Invalid backwards transition from SERVED rejected
        self.client.force_authenticate(user=self.owner)
        bad = self.client.post(
            f"/api/v1/orders/{order_id}/transition/",
            {"status": OrderStatus.PREPARING},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)
