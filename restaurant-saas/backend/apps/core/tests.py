from django.test import TestCase
from django.urls import reverse


class HealthCheckTests(TestCase):
    def test_health_endpoint_returns_ok(self):
        response = self.client.get(reverse("health-check"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["database"], "up")

    def test_cors_preflight_allows_tenant_and_idempotency_headers(self):
        response = self.client.options(
            "/api/v1/orders/",
            HTTP_ORIGIN="http://localhost:5173",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type,x-restaurant-id,idempotency-key",
        )
        self.assertEqual(response.status_code, 200)
        allowed = response.headers.get("Access-Control-Allow-Headers", "").lower()
        self.assertIn("x-restaurant-id", allowed)
        self.assertIn("idempotency-key", allowed)
