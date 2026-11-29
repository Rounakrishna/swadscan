from .base import *  # noqa: F401, F403

DEBUG = env_bool("DJANGO_DEBUG", True)  # noqa: F405

if not os.environ.get("REDIS_URL"):  # noqa: F405
    # Keep Redis default in dev; override via REDIS_URL when running locally without Redis
    pass
