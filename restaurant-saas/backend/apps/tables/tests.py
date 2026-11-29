from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.menu.models import Category, MenuItem
from apps.subscriptions.models import RestaurantSubscription, SubscriptionPlan
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class TableAndPublicQRMenuTests(APITestCase):
    def setUp(self):
        self.owner1 = User.objects.create_user(email="o1@t.test", password="Password123!", full_name="O1")
        self.r1 = Restaurant.objects.create(name="Saffron", slug="saffron")
        self.r2 = Restaurant.objects.create(name="Other", slug="other")
        StaffMembership.objects.create(restaurant=self.r1, user=self.owner1, role=StaffRole.OWNER, is_default=True)

        plan = SubscriptionPlan.objects.create(code="starter", name="Starter", max_tables=1)
        RestaurantSubscription.objects.create(
            restaurant=self.r1,
            plan=plan,
            current_period_end=timezone.now() + timedelta(days=30),
        )

        c1 = Category.objects.create(restaurant=self.r1, name="Plates")
        c2 = Category.objects.create(restaurant=self.r2, name="Secret Other Menu")
        MenuItem.objects.create(restaurant=self.r1, category=c1, name="Risotto", price=Decimal("18.00"))
        MenuItem.objects.create(restaurant=self.r2, category=c2, name="Hidden Dish", price=Decimal("22.00"))

    def test_table_crud_qr_svg_rotation_and_public_isolation(self):
        self.client.force_authenticate(user=self.owner1)
        create_res = self.client.post(
            "/api/v1/tables/",
            {"table_number": "T-01", "section": "Patio", "capacity": 4},
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)
        table_id = create_res.data["id"]
        token_v1 = create_res.data["qr_token"]

        # Quota=1 enforced on 2nd table
        quota_res = self.client.post(
            "/api/v1/tables/",
            {"table_number": "T-02", "section": "Main", "capacity": 2},
            format="json",
        )
        self.assertEqual(quota_res.status_code, 403)

        # SVG endpoint works
        svg_res = self.client.get(f"/api/v1/tables/{table_id}/qr-svg/")
        self.assertEqual(svg_res.status_code, 200)
        self.assertIn("image/svg+xml", svg_res["Content-Type"])
        self.assertIn("<svg", svg_res.content.decode("utf-8"))

        # Public menu resolves ONLY r1 data without auth
        self.client.force_authenticate(user=None)
        pub_res = self.client.get(f"/api/v1/public/menu/{token_v1}/")
        self.assertEqual(pub_res.status_code, 200)
        self.assertEqual(pub_res.data["restaurant"]["slug"], "saffron")
        self.assertEqual(pub_res.data["table"]["table_number"], "T-01")
        cat_names = [c["name"] for c in pub_res.data["categories"]]
        self.assertEqual(cat_names, ["Plates"])

        # Rotating QR invalidates token_v1
        self.client.force_authenticate(user=self.owner1)
        rot_res = self.client.post(f"/api/v1/tables/{table_id}/rotate-qr/")
        self.assertEqual(rot_res.status_code, 200)
        token_v2 = rot_res.data["qr_token"]
        self.assertNotEqual(token_v1, token_v2)

        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(f"/api/v1/public/menu/{token_v1}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/public/menu/{token_v2}/").status_code, 200)

        # Inactive table blocks public menu
        DiningTable.objects.filter(id=table_id).update(is_active=False)
        self.assertEqual(self.client.get(f"/api/v1/public/menu/{token_v2}/").status_code, 403)
