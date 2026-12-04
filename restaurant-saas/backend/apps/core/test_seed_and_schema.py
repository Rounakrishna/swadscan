from django.core.management import call_command
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.orders.models import Order
from apps.subscriptions.models import SubscriptionPlan
from apps.tenants.models import Restaurant


class SeedDemoAndOpenAPITests(APITestCase):
    def test_seed_demo_is_idempotent(self):
        call_command("seed_demo")
        call_command("seed_demo")

        self.assertEqual(SubscriptionPlan.objects.count(), 4)
        self.assertTrue(SubscriptionPlan.objects.filter(code="trial", trial_days=7).exists())
        self.assertTrue(SubscriptionPlan.objects.filter(code="essential", monthly_price="499.00", max_tables=5).exists())
        self.assertTrue(SubscriptionPlan.objects.filter(code="growth", monthly_price="799.00", is_recommended=True).exists())
        self.assertTrue(SubscriptionPlan.objects.filter(code="custom-digital-solutions", is_custom=True).exists())
        self.assertEqual(Restaurant.objects.count(), 2)
        self.assertTrue(User.objects.filter(email="admin@dinepulse.io", is_platform_admin=True).exists())
        self.assertEqual(Order.objects.count(), 2)

        # Verify seeded QR menu resolves publicly
        res = self.client.get("/api/v1/public/menu/saffron-table-01-demo/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["restaurant"]["slug"], "saffron-ember")

    def test_openapi_schema_and_docs_endpoints_render(self):
        schema_res = self.client.get("/api/schema/")
        self.assertEqual(schema_res.status_code, 200)
        docs_res = self.client.get("/api/docs/")
        self.assertEqual(docs_res.status_code, 200)
