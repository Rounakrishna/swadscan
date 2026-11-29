from decimal import Decimal

from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.menu.models import Category, MenuItem
from apps.orders.models import OrderStatus
from apps.orders.services import place_public_order, transition_order_status
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class TenantAnalyticsTests(APITestCase):
    def setUp(self):
        self.owner1 = User.objects.create_user(email="o1@an.test", password="Password123!", full_name="O1")
        self.waiter1 = User.objects.create_user(email="w1@an.test", password="Password123!", full_name="W1")

        self.r1 = Restaurant.objects.create(name="R1", slug="r1-an", tax_rate_percent=Decimal("0.00"))
        self.r2 = Restaurant.objects.create(name="R2", slug="r2-an", tax_rate_percent=Decimal("0.00"))

        StaffMembership.objects.create(restaurant=self.r1, user=self.owner1, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.waiter1, role=StaffRole.WAITER, is_default=True)

        self.t1 = DiningTable.objects.create(restaurant=self.r1, table_number="T-1")
        self.t2 = DiningTable.objects.create(restaurant=self.r2, table_number="T-1")
        c1 = Category.objects.create(restaurant=self.r1, name="Mains")
        c2 = Category.objects.create(restaurant=self.r2, name="Mains")
        self.m1 = MenuItem.objects.create(restaurant=self.r1, category=c1, name="Steak", price=Decimal("30.00"))
        self.m2 = MenuItem.objects.create(restaurant=self.r2, category=c2, name="Other", price=Decimal("99.00"))

        # 2 orders in r1 (1 served, 1 cancelled), 1 order in r2
        o1, _ = place_public_order(
            qr_token=self.t1.qr_token,
            validated_payload={"items": [{"menu_item_id": self.m1.id, "quantity": 2, "addon_option_ids": []}]},
            idempotency_key="an-1",
        )
        transition_order_status(
            restaurant=self.r1,
            order_id=o1.id,
            target_status=OrderStatus.CONFIRMED,
            actor_user=self.owner1,
            actor_role=StaffRole.OWNER,
        )
        transition_order_status(
            restaurant=self.r1,
            order_id=o1.id,
            target_status=OrderStatus.PREPARING,
            actor_user=self.owner1,
            actor_role=StaffRole.OWNER,
        )
        transition_order_status(
            restaurant=self.r1,
            order_id=o1.id,
            target_status=OrderStatus.READY,
            actor_user=self.owner1,
            actor_role=StaffRole.OWNER,
        )
        transition_order_status(
            restaurant=self.r1,
            order_id=o1.id,
            target_status=OrderStatus.SERVED,
            actor_user=self.owner1,
            actor_role=StaffRole.OWNER,
        )

        o_cancel, _ = place_public_order(
            qr_token=self.t1.qr_token,
            validated_payload={"items": [{"menu_item_id": self.m1.id, "quantity": 1, "addon_option_ids": []}]},
            idempotency_key="an-2",
        )
        transition_order_status(
            restaurant=self.r1,
            order_id=o_cancel.id,
            target_status=OrderStatus.CANCELLED,
            actor_user=self.owner1,
            actor_role=StaffRole.OWNER,
        )

        # R2 order must not leak into R1 analytics
        place_public_order(
            qr_token=self.t2.qr_token,
            validated_payload={"items": [{"menu_item_id": self.m2.id, "quantity": 1, "addon_option_ids": []}]},
            idempotency_key="an-3",
        )

    def test_analytics_isolated_and_rbac_enforced(self):
        self.client.force_authenticate(user=self.waiter1)
        self.assertEqual(self.client.get("/api/v1/analytics/summary/").status_code, 403)

        self.client.force_authenticate(user=self.owner1)
        res = self.client.get("/api/v1/analytics/summary/?days=30")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["total_orders"], 2)
        self.assertEqual(res.data["completed_orders"], 1)
        self.assertEqual(res.data["cancelled_orders"], 1)
        self.assertEqual(res.data["gross_revenue"], "60.00")
        self.assertEqual(res.data["top_items"][0]["item_name"], "Steak")
        self.assertEqual(res.data["top_items"][0]["quantity_sold"], 2)
