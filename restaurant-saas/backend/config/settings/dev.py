from .base import *  # noqa: F401, F403

DEBUG = env_bool("DJANGO_DEBUG", True)  # noqa: F405

if env_bool("DEV_ALLOW_ALL_HOSTS", True):  # noqa: F405
    ALLOWED_HOSTS = ["*"]

if env_bool("DEV_CORS_ALLOW_ALL", True):  # noqa: F405
    CORS_ALLOW_ALL_ORIGINS = True
    CORS_ALLOWED_ORIGIN_REGEXES = [r"^https?://.*"]

CSRF_TRUSTED_ORIGINS = list(
    dict.fromkeys(
        [
            *CSRF_TRUSTED_ORIGINS,  # noqa: F405
            "http://103.195.7.79:5173",
            "http://103.195.7.79:8000",
            "http://103.195.7.79",
        ]
    )
)

if not os.environ.get("REDIS_URL"):  # noqa: F405
    # Keep Redis default in dev; override via REDIS_URL when running locally without Redis
    pass
