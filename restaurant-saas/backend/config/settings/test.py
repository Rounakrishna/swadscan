import os

from .base import *  # noqa: F401, F403

INSTALLED_APPS = [app for app in INSTALLED_APPS if app != "daphne"]  # noqa: F405
MIDDLEWARE = [m for m in MIDDLEWARE if "whitenoise" not in m.lower()]  # noqa: F405

DEBUG = False
SECRET_KEY = "test-secret-key-for-automated-testing-only-do-not-use-in-prod"
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

if os.environ.get("TEST_USE_POSTGRES", "").lower() in {"1", "true", "yes"}:
    import dj_database_url

    DATABASES = {
        "default": dj_database_url.parse(
            os.environ.get(
                "TEST_DATABASE_URL",
                os.environ.get(
                    "DATABASE_URL",
                    "postgresql://restaurant_saas:restaurant_saas_dev_password@localhost:5432/restaurant_saas_test",
                ),
            )
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": ":memory:",
        }
    }

CHANNEL_LAYERS = {}

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
    }
}

CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TASK_STORE_EAGER_RESULT = False
CELERY_BROKER_URL = "memory://localhost/"
CELERY_RESULT_BACKEND = None
WHATSAPP_ENABLED = False
