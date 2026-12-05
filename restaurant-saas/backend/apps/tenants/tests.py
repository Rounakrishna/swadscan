import tempfile
from datetime import timedelta
from io import BytesIO
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.subscriptions.models import RestaurantSubscription, SubscriptionPlan
from apps.tables.models import DiningTable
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


class RestaurantBrandingUploadTests(APITestCase):
    def setUp(self):
        self.owner1 = User.objects.create_user(
            email="owner@brand.test", password="Password123!", full_name="Brand Owner"
        )
        self.waiter1 = User.objects.create_user(
            email="waiter@brand.test", password="Password123!", full_name="Brand Waiter"
        )
        self.r1 = Restaurant.objects.create(name="Brand Bistro", slug="brand-bistro")
        self.r2 = Restaurant.objects.create(name="Other Place", slug="other-place")
        StaffMembership.objects.create(
            restaurant=self.r1, user=self.owner1, role=StaffRole.OWNER, is_default=True
        )
        StaffMembership.objects.create(
            restaurant=self.r1, user=self.waiter1, role=StaffRole.WAITER, is_default=True
        )
        self.table = DiningTable.objects.create(restaurant=self.r1, table_number="T-01")

    @staticmethod
    def _make_image(fmt: str = "PNG", size=(120, 120), ext: str = "png", name: str = "img"):
        buf = BytesIO()
        img = Image.new("RGB", size, color=(245, 166, 35))
        img.save(buf, format=fmt)
        content_type = "image/jpeg" if fmt == "JPEG" else f"image/{fmt.lower()}"
        return SimpleUploadedFile(f"{name}.{ext}", buf.getvalue(), content_type=content_type)

    def test_upload_replace_serve_and_remove_branding_persists_per_tenant(self):
        with tempfile.TemporaryDirectory() as media_dir, override_settings(MEDIA_ROOT=media_dir):
            self.client.force_authenticate(user=self.owner1)
            logo_file = self._make_image("PNG", (240, 240), "png", "logo")
            banner_file = self._make_image("WEBP", (1280, 720), "webp", "banner")

            res = self.client.post(
                reverse("tenant-branding"),
                {"logo": logo_file, "banner": banner_file},
                format="multipart",
            )
            self.assertEqual(res.status_code, 200)
            self.assertIn(f"/media/restaurants/{self.r1.id}/branding/logo-", res.data["logo_url"])
            self.assertIn(f"/media/restaurants/{self.r1.id}/branding/banner-", res.data["cover_image_url"])

            first_logo_url = res.data["logo_url"]
            rel_logo = first_logo_url.replace("/media/", "", 1)
            self.assertTrue((Path(media_dir) / rel_logo).exists())

            # Public QR menu exposes the persisted branding URLs
            menu_res = self.client.get(f"/api/v1/public/menu/{self.table.qr_token}/")
            self.assertEqual(menu_res.status_code, 200)
            self.assertEqual(menu_res.data["restaurant"]["logo_url"], first_logo_url)
            self.assertEqual(menu_res.data["restaurant"]["cover_image_url"], res.data["cover_image_url"])

            # Settings endpoint persists across subsequent fetches
            settings_res = self.client.get(reverse("tenant-settings"))
            self.assertEqual(settings_res.status_code, 200)
            self.assertEqual(settings_res.data["logo_url"], first_logo_url)

            # Uploaded media route serves the image bytes directly
            media_res = self.client.get(first_logo_url)
            self.assertEqual(media_res.status_code, 200)
            streamed = b"".join(media_res.streaming_content)
            media_res.close()
            self.assertGreater(len(streamed), 0)

            # Replacing logo removes old file and stores new JPG image
            new_logo = self._make_image("JPEG", (300, 300), "jpg", "logo2")
            replace_res = self.client.post(
                reverse("tenant-branding"),
                {"logo": new_logo},
                format="multipart",
            )
            self.assertEqual(replace_res.status_code, 200)
            self.assertNotEqual(replace_res.data["logo_url"], first_logo_url)
            self.assertFalse((Path(media_dir) / rel_logo).exists())

            # Removing logo clears logo_url and deletes file while leaving banner intact
            del_res = self.client.delete(f"{reverse('tenant-branding')}?kind=logo")
            self.assertEqual(del_res.status_code, 200)
            self.assertEqual(del_res.data["logo_url"], "")
            self.assertNotEqual(del_res.data["cover_image_url"], "")
            self.assertTrue(
                AuditLog.objects.for_tenant(self.r1).filter(action="restaurant.branding_updated").exists()
            )

    def test_branding_validation_and_rbac_enforcement(self):
        with tempfile.TemporaryDirectory() as media_dir, override_settings(MEDIA_ROOT=media_dir):
            # Waiter forbidden
            self.client.force_authenticate(user=self.waiter1)
            waiter_res = self.client.post(
                reverse("tenant-branding"),
                {"logo": self._make_image()},
                format="multipart",
            )
            self.assertEqual(waiter_res.status_code, 403)

            # Cross-tenant header rejected
            self.client.force_authenticate(user=self.owner1)
            self.client.credentials(HTTP_X_RESTAURANT_ID=str(self.r2.id))
            spoof_res = self.client.post(
                reverse("tenant-branding"),
                {"logo": self._make_image()},
                format="multipart",
            )
            self.assertEqual(spoof_res.status_code, 403)
            self.client.credentials()

            # Spoofed non-image bytes rejected
            bad_file = SimpleUploadedFile("fake.png", b"not an image", content_type="image/png")
            bad_res = self.client.post(
                reverse("tenant-branding"),
                {"logo": bad_file},
                format="multipart",
            )
            self.assertEqual(bad_res.status_code, 400)

            # Disallowed SVG extension/type rejected
            svg_file = SimpleUploadedFile(
                "logo.svg", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", content_type="image/svg+xml"
            )
            svg_res = self.client.post(
                reverse("tenant-branding"),
                {"logo": svg_file},
                format="multipart",
            )
            self.assertEqual(svg_res.status_code, 400)

            # Oversized logo (> 2 MB) rejected
            huge_logo = SimpleUploadedFile("huge.png", b"\x89PNG\r\n\x1a\n" + b"0" * (2 * 1024 * 1024 + 100), content_type="image/png")
            size_res = self.client.post(
                reverse("tenant-branding"),
                {"logo": huge_logo},
                format="multipart",
            )
            self.assertEqual(size_res.status_code, 400)
