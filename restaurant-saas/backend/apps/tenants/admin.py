from django.contrib import admin

from .models import Restaurant, StaffMembership


@admin.register(Restaurant)
class RestaurantAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "currency", "is_active", "accepting_orders", "created_at"]
    search_fields = ["name", "slug"]
    list_filter = ["is_active", "accepting_orders"]


@admin.register(StaffMembership)
class StaffMembershipAdmin(admin.ModelAdmin):
    list_display = ["user", "restaurant", "role", "is_active", "is_default"]
    list_filter = ["role", "is_active"]
    search_fields = ["user__email", "restaurant__name"]
