from django.contrib import admin

from .models import DiningTable


@admin.register(DiningTable)
class DiningTableAdmin(admin.ModelAdmin):
    list_display = ["table_number", "restaurant", "section", "capacity", "is_active", "qr_rotated_at"]
    list_filter = ["is_active"]
    search_fields = ["table_number", "qr_token"]
