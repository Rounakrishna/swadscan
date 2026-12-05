from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView


def serve_media_file(request, path: str):
    return serve(request, path, document_root=settings.MEDIA_ROOT)

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/tenant/", include("apps.tenants.urls")),
    path("api/v1/tenant/", include("apps.audit.urls")),
    path("api/v1/menu/", include("apps.menu.urls")),
    path("api/v1/tables/", include("apps.tables.urls")),
    path("api/v1/orders/", include("apps.orders.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/subscriptions/", include("apps.subscriptions.urls")),
    path("api/v1/analytics/", include("apps.analytics.urls")),
    path("api/v1/platform/", include("apps.subscriptions.platform_urls")),
    path("api/v1/public/", include("apps.tables.public_urls")),
    path("api/v1/public/", include("apps.orders.public_urls")),
    re_path(r"^media/(?P<path>.*)$", serve_media_file),
]
