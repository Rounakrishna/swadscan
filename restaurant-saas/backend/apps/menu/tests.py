from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.menu.models import AddonGroup, Category, MenuItem, SelectionType
from apps.subscriptions.models import RestaurantSubscription, SubscriptionPlan
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class MenuAPITests(APITestCase):
    def setUp(self):
        self.owner1 = User.objects.create_user(email="o1@m.test", password="Password123!", full_name="O1")
        self.kitchen1 = User.objects.create_user(email="k1@m.test", password="Password123!", full_name="K1")
        self.owner2 = User.objects.create_user(email="o2@m.test", password="Password123!", full_name="O2")

        self.r1 = Restaurant.objects.create(name="R1", slug="r1")
        self.r2 = Restaurant.objects.create(name="R2", slug="r2")

        StaffMembership.objects.create(restaurant=self.r1, user=self.owner1, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=self.r1, user=self.kitchen1, role=StaffRole.KITCHEN, is_default=True)
        StaffMembership.objects.create(restaurant=self.r2, user=self.owner2, role=StaffRole.OWNER, is_default=True)

        self.plan = SubscriptionPlan.objects.create(code="starter", name="Starter", max_menu_items=2)
        RestaurantSubscription.objects.create(
            restaurant=self.r1,
            plan=self.plan,
            current_period_end=timezone.now() + timedelta(days=30),
        )

        self.cat1 = Category.objects.create(restaurant=self.r1, name="Starters")
        self.cat2 = Category.objects.create(restaurant=self.r2, name="Mains")

    def test_cross_tenant_category_on_menu_item_rejected(self):
        self.client.force_authenticate(user=self.owner1)
        res = self.client.post(
            "/api/v1/menu/items/",
            {
                "category": str(self.cat2.id),
                "name": "Sneaky Item",
                "price": "10.00",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 400)

        # Client-supplied foreign restaurant_id also rejected
        spoof_res = self.client.post(
            "/api/v1/menu/categories/",
            {"name": "Drinks", "restaurant": str(self.r2.id)},
            format="json",
        )
        self.assertEqual(spoof_res.status_code, 400)

    def test_menu_crud_addons_and_quota(self):
        self.client.force_authenticate(user=self.owner1)
        r1 = self.client.post(
            "/api/v1/menu/items/",
            {"category": str(self.cat1.id), "name": "Truffle Fries", "price": "8.50"},
            format="json",
        )
        self.assertEqual(r1.status_code, 201)
        item_id = r1.data["id"]

        grp = self.client.post(
            "/api/v1/menu/addon-groups/",
            {
                "menu_item": item_id,
                "name": "Dip",
                "selection_type": SelectionType.SINGLE,
                "is_required": True,
                "min_select": 1,
                "max_select": 1,
            },
            format="json",
        )
        self.assertEqual(grp.status_code, 201)

        opt = self.client.post(
            "/api/v1/menu/addon-options/",
            {"group": grp.data["id"], "name": "Garlic Aioli", "price_delta": "1.50"},
            format="json",
        )
        self.assertEqual(opt.status_code, 201)

        # 2nd item succeeds (quota=2), 3rd fails with 403
        r2 = self.client.post(
            "/api/v1/menu/items/",
            {"category": str(self.cat1.id), "name": "Bruschetta", "price": "7.00"},
            format="json",
        )
        self.assertEqual(r2.status_code, 201)
        r3 = self.client.post(
            "/api/v1/menu/items/",
            {"category": str(self.cat1.id), "name": "Calamari", "price": "11.00"},
            format="json",
        )
        self.assertEqual(r3.status_code, 403)

    def test_kitchen_can_toggle_availability_but_cannot_create_item(self):
        item = MenuItem.objects.create(
            restaurant=self.r1,
            category=self.cat1,
            name="Soup",
            price=Decimal("6.00"),
            is_available=True,
        )
        self.client.force_authenticate(user=self.kitchen1)
        forbidden = self.client.post(
            "/api/v1/menu/items/",
            {"category": str(self.cat1.id), "name": "Blocked", "price": "5.00"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, 403)

        toggle = self.client.post(f"/api/v1/menu/items/{item.id}/toggle-availability/")
        self.assertEqual(toggle.status_code, 200)
        self.assertFalse(toggle.data["is_available"])
        self.assertEqual(AddonGroup.objects.for_tenant(self.r1).count(), 0)
