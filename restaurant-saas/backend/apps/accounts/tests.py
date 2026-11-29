from django.conf import settings
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class AuthFlowTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="chef@ember.test",
            password="StrongPassword123!",
            full_name="Head Chef",
        )
        self.restaurant = Restaurant.objects.create(name="Saffron & Ember", slug="saffron-ember")
        StaffMembership.objects.create(
            restaurant=self.restaurant,
            user=self.user,
            role=StaffRole.OWNER,
            is_default=True,
        )

    def test_login_sets_httponly_cookie_and_rotates_refresh(self):
        login_res = self.client.post(
            reverse("auth-login"),
            {"email": "chef@ember.test", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)
        access = login_res.data["access"]
        self.assertTrue(access)
        self.assertEqual(login_res.data["user"]["email"], "chef@ember.test")
        self.assertEqual(len(login_res.data["user"]["memberships"]), 1)

        cookie = login_res.cookies.get(settings.JWT_REFRESH_COOKIE_NAME)
        self.assertIsNotNone(cookie)
        self.assertTrue(cookie["httponly"])
        old_refresh_value = cookie.value

        # Access /me with Bearer access token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        me_res = self.client.get(reverse("auth-me"))
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.data["full_name"], "Head Chef")

        # Refresh using HttpOnly cookie rotates token and blacklists old token
        self.client.credentials()
        refresh_res = self.client.post(reverse("auth-refresh"))
        self.assertEqual(refresh_res.status_code, 200)
        new_cookie = refresh_res.cookies.get(settings.JWT_REFRESH_COOKIE_NAME)
        self.assertIsNotNone(new_cookie)
        self.assertNotEqual(new_cookie.value, old_refresh_value)

        # Attempting to reuse blacklisted old refresh token must fail
        reuse_res = self.client.post(
            reverse("auth-refresh"),
            {"refresh": old_refresh_value},
            format="json",
        )
        # Clear cookie in client before sending body token to ensure old token fails
        self.client.cookies.clear()
        reuse_res = self.client.post(
            reverse("auth-refresh"),
            {"refresh": old_refresh_value},
            format="json",
        )
        self.assertEqual(reuse_res.status_code, 401)

    def test_logout_blacklists_refresh_and_clears_cookie(self):
        login_res = self.client.post(
            reverse("auth-login"),
            {"email": "chef@ember.test", "password": "StrongPassword123!"},
            format="json",
        )
        refresh_val = login_res.cookies[settings.JWT_REFRESH_COOKIE_NAME].value

        logout_res = self.client.post(reverse("auth-logout"))
        self.assertEqual(logout_res.status_code, 200)

        self.client.cookies.clear()
        refresh_after = self.client.post(
            reverse("auth-refresh"),
            {"refresh": refresh_val},
            format="json",
        )
        self.assertEqual(refresh_after.status_code, 401)

    def test_change_password_and_invalid_login(self):
        bad_res = self.client.post(
            reverse("auth-login"),
            {"email": "chef@ember.test", "password": "wrong"},
            format="json",
        )
        self.assertEqual(bad_res.status_code, 401)

        login_res = self.client.post(
            reverse("auth-login"),
            {"email": "chef@ember.test", "password": "StrongPassword123!"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_res.data['access']}")
        pw_res = self.client.post(
            reverse("auth-change-password"),
            {"old_password": "StrongPassword123!", "new_password": "NewStrongPassword999!"},
            format="json",
        )
        self.assertEqual(pw_res.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewStrongPassword999!"))
