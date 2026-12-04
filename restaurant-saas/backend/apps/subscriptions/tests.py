from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.menu.models import Category, MenuItem
from apps.orders.models import Order
from apps.subscriptions.models import (
    BillingCycle,
    RestaurantSubscription,
    SubscriptionInvoice,
    SubscriptionPlan,
    SubscriptionStatus,
)
from apps.subscriptions.tasks import sync_subscription_statuses
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class SubscriptionAndSuperAdminTests(APITestCase):
    def setUp(self):
        self.platform_admin = User.objects.create_superuser(
            email="super@dinepulse.io", password="Password123!", full_name="Super Admin"
        )
        self.owner = User.objects.create_user(
            email="owner@sub.test", password="Password123!", full_name="Owner"
        )
        self.manager = User.objects.create_user(
            email="mgr@sub.test", password="Password123!", full_name="Manager"
        )

        self.starter, _ = SubscriptionPlan.objects.update_or_create(
            code="starter",
            defaults={
                "name": "Starter",
                "monthly_price": Decimal("29.00"),
                "yearly_price": Decimal("290.00"),
                "max_tables": 1,
                "max_menu_items": 10,
                "max_staff": 5,
                "sort_order": 1,
            },
        )
        self.growth, _ = SubscriptionPlan.objects.update_or_create(
            code="growth",
            defaults={
                "name": "Growth",
                "monthly_price": Decimal("799.00"),
                "yearly_price": Decimal("7990.00"),
                "max_tables": 25,
                "max_menu_items": 200,
                "max_staff": 20,
                "sort_order": 2,
            },
        )

        self.r1 = Restaurant.objects.create(name="R1", slug="r1-sub")
        StaffMembership.objects.create(restaurant=self.r1, user=self.owner, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.manager, role=StaffRole.MANAGER, is_default=True)
        self.sub = RestaurantSubscription.objects.create(
            restaurant=self.r1,
            plan=self.starter,
            status=SubscriptionStatus.ACTIVE,
            billing_cycle=BillingCycle.MONTHLY,
            current_period_end=timezone.now() + timedelta(days=30),
        )

    def test_plan_upgrade_downgrade_protection_and_invoices(self):
        # Manager cannot change plan (Owner-only)
        self.client.force_authenticate(user=self.manager)
        self.assertEqual(
            self.client.post(
                "/api/v1/subscriptions/change-plan/",
                {"plan_id": str(self.growth.id), "billing_cycle": BillingCycle.MONTHLY},
                format="json",
            ).status_code,
            403,
        )

        # Owner upgrades to Growth
        self.client.force_authenticate(user=self.owner)
        up = self.client.post(
            "/api/v1/subscriptions/change-plan/",
            {"plan_id": str(self.growth.id), "billing_cycle": BillingCycle.YEARLY},
            format="json",
        )
        self.assertEqual(up.status_code, 200)
        self.assertEqual(up.data["plan"]["code"], "growth")
        self.assertEqual(SubscriptionInvoice.objects.for_tenant(self.r1).count(), 1)
        self.assertEqual(SubscriptionInvoice.objects.for_tenant(self.r1).first().amount, Decimal("7990.00"))

        # Add 2 tables -> cannot downgrade back to Starter (max_tables=1)
        DiningTable.objects.create(restaurant=self.r1, table_number="T-01")
        DiningTable.objects.create(restaurant=self.r1, table_number="T-02")
        down = self.client.post(
            "/api/v1/subscriptions/change-plan/",
            {"plan_id": str(self.starter.id), "billing_cycle": BillingCycle.MONTHLY},
            format="json",
        )
        self.assertEqual(down.status_code, 400)

    def test_platform_super_admin_access_and_provisioning(self):
        # Regular restaurant owner cannot access /platform/*
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get("/api/v1/platform/overview/").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/platform/tenants/").status_code, 403)

        # Super Admin can view overview & provision a new restaurant tenant
        self.client.force_authenticate(user=self.platform_admin)
        ov = self.client.get("/api/v1/platform/overview/")
        self.assertEqual(ov.status_code, 200)
        self.assertEqual(ov.data["total_tenants"], 1)

        prov = self.client.post(
            "/api/v1/platform/tenants/",
            {
                "name": "Bistro Verde",
                "slug": "bistro-verde",
                "cuisine_type": "Italian",
                "currency": "USD",
                "currency_symbol": "$",
                "owner_email": "boss@bistroverde.test",
                "owner_name": "Elena Rossi",
                "plan_id": str(self.growth.id),
                "billing_cycle": BillingCycle.MONTHLY,
            },
            format="json",
        )
        self.assertEqual(prov.status_code, 201)
        self.assertEqual(prov.data["current_plan_code"], "growth")

        # Expired scheduled cancel synced by Celery task
        RestaurantSubscription.objects.filter(pk=self.sub.pk).update(
            cancel_at_period_end=True,
            current_period_end=timezone.now() - timedelta(hours=1),
        )
        updated = sync_subscription_statuses()
        self.assertEqual(updated, 1)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, SubscriptionStatus.CANCELLED)

    def test_seven_day_trial_expires_while_preserving_data_and_qr(self):
        trial_plan = SubscriptionPlan.objects.get(code="trial")
        self.assertEqual(trial_plan.trial_days, 7)

        self.client.force_authenticate(user=self.platform_admin)
        prov = self.client.post(
            "/api/v1/platform/tenants/",
            {
                "name": "Trial Cafe",
                "slug": "trial-cafe",
                "owner_email": "trialowner@cafe.test",
                "owner_name": "Trial Owner",
                "plan_id": str(trial_plan.id),
                "billing_cycle": BillingCycle.TRIAL,
            },
            format="json",
        )
        self.assertEqual(prov.status_code, 201)
        self.assertEqual(prov.data["subscription_status"], SubscriptionStatus.TRIALING)
        self.assertEqual(prov.data["billing_cycle"], BillingCycle.TRIAL)

        trial_rest = Restaurant.objects.get(slug="trial-cafe")
        sub = RestaurantSubscription.objects.get(restaurant=trial_rest)
        delta_days = (sub.trial_ends_at - sub.current_period_start).days
        self.assertEqual(delta_days, 7)

        table = DiningTable.objects.create(restaurant=trial_rest, table_number="T-01")
        cat = Category.objects.create(restaurant=trial_rest, name="Coffee")
        dish = MenuItem.objects.create(restaurant=trial_rest, category=cat, name="Espresso", price=Decimal("4.00"))

        # Orders succeed during active 7-day trial
        ok_order = self.client.post(
            f"/api/v1/public/menu/{table.qr_token}/orders/",
            {"items": [{"menu_item_id": str(dish.id), "quantity": 1}]},
            format="json",
        )
        self.assertEqual(ok_order.status_code, 201)

        # Simulate 7 days passing -> trial ends
        expired_at = timezone.now() - timedelta(minutes=5)
        RestaurantSubscription.objects.filter(pk=sub.pk).update(
            trial_ends_at=expired_at,
            current_period_end=expired_at,
        )

        # Public QR menu reflects expiry live while keeping restaurant, QR token & dishes intact
        menu_res = self.client.get(f"/api/v1/public/menu/{table.qr_token}/")
        self.assertEqual(menu_res.status_code, 200)
        self.assertFalse(menu_res.data["restaurant"]["accepting_orders"])
        self.assertEqual(menu_res.data["restaurant"]["subscription_status"], SubscriptionStatus.EXPIRED)

        sub.refresh_from_db()
        self.assertEqual(sub.status, SubscriptionStatus.EXPIRED)
        self.assertTrue(Restaurant.objects.filter(pk=trial_rest.pk).exists())
        self.assertTrue(DiningTable.objects.filter(pk=table.pk, qr_token=table.qr_token).exists())
        self.assertTrue(MenuItem.objects.filter(pk=dish.pk).exists())
        self.assertEqual(Order.objects.for_tenant(trial_rest).count(), 1)

        # Ordering is blocked once trial expires
        blocked_order = self.client.post(
            f"/api/v1/public/menu/{table.qr_token}/orders/",
            {"items": [{"menu_item_id": str(dish.id), "quantity": 1}]},
            format="json",
        )
        self.assertEqual(blocked_order.status_code, 403)

        # Owner cannot reuse 7-day free trial again via self-service, must pick paid plan
        trial_owner = User.objects.get(email="trialowner@cafe.test")
        self.client.force_authenticate(user=trial_owner)
        re_trial = self.client.post(
            "/api/v1/subscriptions/change-plan/",
            {"plan_id": str(trial_plan.id), "billing_cycle": BillingCycle.TRIAL},
            format="json",
        )
        self.assertEqual(re_trial.status_code, 400)

        upgrade = self.client.post(
            "/api/v1/subscriptions/change-plan/",
            {"plan_id": str(self.starter.id), "billing_cycle": BillingCycle.MONTHLY},
            format="json",
        )
        self.assertEqual(upgrade.status_code, 200)
        self.assertEqual(upgrade.data["status"], SubscriptionStatus.ACTIVE)

        restored_order = self.client.post(
            f"/api/v1/public/menu/{table.qr_token}/orders/",
            {"items": [{"menu_item_id": str(dish.id), "quantity": 1}]},
            format="json",
        )
        self.assertEqual(restored_order.status_code, 201)

    def test_monthly_period_expiry_and_celery_sync_preserves_data(self):
        table = DiningTable.objects.create(restaurant=self.r1, table_number="M-01")
        RestaurantSubscription.objects.filter(pk=self.sub.pk).update(
            status=SubscriptionStatus.ACTIVE,
            billing_cycle=BillingCycle.MONTHLY,
            cancel_at_period_end=False,
            current_period_end=timezone.now() - timedelta(minutes=10),
        )
        updated = sync_subscription_statuses()
        self.assertEqual(updated, 1)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, SubscriptionStatus.EXPIRED)
        # All data including QR table remains intact until Super Admin deletes
        self.assertTrue(Restaurant.objects.filter(pk=self.r1.pk).exists())
        self.assertTrue(DiningTable.objects.filter(pk=table.pk).exists())

    def test_super_admin_delete_restaurant_with_orders_cascades_cleanly(self):
        table = DiningTable.objects.create(restaurant=self.r1, table_number="D-01")
        cat = Category.objects.create(restaurant=self.r1, name="Starters")
        dish = MenuItem.objects.create(restaurant=self.r1, category=cat, name="Soup", price=Decimal("6.00"))
        order_res = self.client.post(
            f"/api/v1/public/menu/{table.qr_token}/orders/",
            {"items": [{"menu_item_id": str(dish.id), "quantity": 1}]},
            format="json",
        )
        self.assertEqual(order_res.status_code, 201)

        self.client.force_authenticate(user=self.platform_admin)
        del_res = self.client.delete(f"/api/v1/platform/tenants/{self.r1.id}/")
        self.assertEqual(del_res.status_code, 204)

        self.assertFalse(Restaurant.objects.filter(pk=self.r1.pk).exists())
        self.assertFalse(DiningTable.objects.filter(pk=table.pk).exists())
        self.assertFalse(Order.objects.filter(restaurant_id=self.r1.pk).exists())
        self.assertFalse(RestaurantSubscription.objects.filter(pk=self.sub.pk).exists())
        self.assertTrue(
            AuditLog.objects.filter(action="platform.tenant_deleted", resource_id=str(self.r1.pk)).exists()
        )

    def test_four_swadscan_plans_and_custom_digital_solutions_guard(self):
        codes = list(
            SubscriptionPlan.objects.filter(
                code__in=["trial", "essential", "growth", "custom-digital-solutions"]
            )
            .order_by("sort_order")
            .values_list("code", flat=True)
        )
        self.assertEqual(codes, ["trial", "essential", "growth", "custom-digital-solutions"])

        essential = SubscriptionPlan.objects.get(code="essential")
        self.assertEqual(essential.monthly_price, Decimal("499.00"))
        self.assertEqual(essential.max_tables, 5)
        self.assertFalse(essential.customer_data_enabled)

        custom = SubscriptionPlan.objects.get(code="custom-digital-solutions")
        self.assertTrue(custom.is_custom)

        # Owner cannot self-activate custom plan (must contact / be assigned by Super Admin)
        self.client.force_authenticate(user=self.owner)
        res = self.client.post(
            "/api/v1/subscriptions/change-plan/",
            {"plan_id": str(custom.id), "billing_cycle": BillingCycle.MONTHLY},
            format="json",
        )
        self.assertEqual(res.status_code, 400)
