from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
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

        self.starter = SubscriptionPlan.objects.create(
            code="starter",
            name="Starter",
            monthly_price=Decimal("29.00"),
            yearly_price=Decimal("290.00"),
            max_tables=1,
            max_menu_items=10,
            max_staff=5,
            sort_order=1,
        )
        self.growth = SubscriptionPlan.objects.create(
            code="growth",
            name="Growth",
            monthly_price=Decimal("79.00"),
            yearly_price=Decimal("790.00"),
            max_tables=25,
            max_menu_items=200,
            max_staff=20,
            sort_order=2,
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
        self.assertEqual(SubscriptionInvoice.objects.for_tenant(self.r1).first().amount, Decimal("790.00"))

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
