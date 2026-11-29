from django.contrib import admin

from .models import RestaurantSubscription, SubscriptionInvoice, SubscriptionPlan


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "monthly_price", "max_tables", "max_menu_items", "max_staff", "is_active"]
    list_filter = ["is_active"]


@admin.register(RestaurantSubscription)
class RestaurantSubscriptionAdmin(admin.ModelAdmin):
    list_display = ["restaurant", "plan", "status", "billing_cycle", "current_period_end"]
    list_filter = ["status", "billing_cycle"]


@admin.register(SubscriptionInvoice)
class SubscriptionInvoiceAdmin(admin.ModelAdmin):
    list_display = ["invoice_number", "restaurant", "amount", "currency", "status", "created_at"]
    list_filter = ["status"]
