from django.urls import path

from .views import TenantAnalyticsSummaryView

urlpatterns = [
    path("summary/", TenantAnalyticsSummaryView.as_view(), name="tenant-analytics-summary"),
]
