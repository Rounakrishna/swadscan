from django.urls import path

from .views import ActiveSubscriptionPlansView, ChangeTenantPlanView, CurrentTenantSubscriptionView

urlpatterns = [
    path("plans/", ActiveSubscriptionPlansView.as_view(), name="subscription-plans"),
    path("current/", CurrentTenantSubscriptionView.as_view(), name="subscription-current"),
    path("change-plan/", ChangeTenantPlanView.as_view(), name="subscription-change-plan"),
]
