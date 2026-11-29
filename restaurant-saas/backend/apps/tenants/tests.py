from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.subscriptions.models import RestaurantSubscription, SubscriptionPlan
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class TenantIsolationAndRBACTests(APITestCase):
    def setUp(self):
        self.owner1 = User.objects.create_user(
            email="owner1@alpha.test", password="Password123!", full_name="Owner One"
        )
        self.manager1 = User.objects.create_user(
            email="mgr1@alpha.test", password="Password123!", full_name="Manager One"
        )
        self.waiter1 = User.objects.create_user(
            email="waiter1@alpha.test", password="Password123!", full_name="Waiter One"
        )
        self.owner2 = User.objects.create_user(
            email="owner2@beta.test", password="Password123!", full_name="Owner Two"
        )

        self.r1 = Restaurant.objects.create(name="Alpha Kitchen", slug="alpha-kitchen")
        self.r2 = Restaurant.objects.create(name="Beta Diner", slug="beta-diner")

        StaffMembership.objects.create(restaurant=self.r1, user=self.owner1, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.manager1, role=StaffRole.MANAGER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.waiter1, role=StaffRole.WAITER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r2, user=self.owner2, role=StaffRole.OWNER, is_default=True)

        self.plan = SubscriptionPlan.objects.create(
            code="starter", name="Starter", max_tables=5, max_menu_items=20, max_staff=4
        )
        RestaurantSubscription.objects.create(
            restaurant=self.r1,
            plan=self.plan,
            current_period_end=timezone.now() + timedelta(days=30),
        )

    def _auth_as(self, user: User, restaurant_id: str | None = None):
        self.client.force_authenticate(user=user)
        if restaurant_id:
            self.client.credentials(HTTP_X_RESTAURANT_ID=restaurant_id)
        else:
            self.client.credentials()

    def test_cross_tenant_header_spoofing_rejected(self):
        self._auth_as(self.owner1, str(self.r2.id))
        res = self.client.get(reverse("tenant-settings"))
        self.assertEqual(res.status_code, 403)

        staff_res = self.client.get("/api/v1/tenant/staff/")
        self.assertEqual(staff_res.status_code, 403)

    def test_tenant_staff_list_is_strictly_isolated(self):
        self._auth_as(self.owner1)
        res = self.client.get("/api/v1/tenant/staff/")
        self.assertEqual(res.status_code, 200)
        emails = {row["email"] for row in res.data["results"]}
        self.assertEqual(emails, {"owner1@alpha.test", "mgr1@alpha.test", "waiter1@alpha.test"})
        self.assertNotIn("owner2@beta.test", emails)

    def test_rbac_enforcement_for_settings_and_staff(self):
        # Waiter cannot update settings or view staff
        self._auth_as(self.waiter1)
        self.assertEqual(self.client.get(reverse("tenant-settings")).status_code, 200)
        self.assertEqual(
            self.client.patch(reverse("tenant-settings"), {"name": "Hacked"}, format="json").status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/v1/tenant/staff/").status_code, 403)

        # Manager cannot invite an Owner
        self._auth_as(self.manager1)
        res = self.client.post(
            "/api/v1/tenant/staff/",
            {"email": "newowner@alpha.test", "full_name": "New Owner", "role": StaffRole.OWNER},
            format="json",
        )
        self.assertEqual(res.status_code, 403)

        # Owner can invite Kitchen staff (4th active staff within quota=4)
        self._auth_as(self.owner1)
        ok_res = self.client.post(
            "/api/v1/tenant/staff/",
            {"email": "cook@alpha.test", "full_name": "Line Cook", "role": StaffRole.KITCHEN},
            format="json",
        )
        self.assertEqual(ok_res.status_code, 201)
        self.assertTrue(
            AuditLog.objects.for_tenant(self.r1).filter(action="staff.invited").exists()
        )

        # 5th active staff exceeds max_staff=4 quota
        quota_res = self.client.post(
            "/api/v1/tenant/staff/",
            {"email": "extra@alpha.test", "full_name": "Extra", "role": StaffRole.WAITER},
            format="json",
        )
        self.assertEqual(quota_res.status_code, 403)

    def test_cannot_deactivate_last_owner(self):
        self._auth_as(self.owner1)
        owner_membership = StaffMembership.objects.get(restaurant=self.r1, user=self.owner1)
        res = self.client.delete(f"/api/v1/tenant/staff/{owner_membership.id}/")
        self.assertEqual(res.status_code, 400)
