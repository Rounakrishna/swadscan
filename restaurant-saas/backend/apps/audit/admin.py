from django.contrib import admin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ["action", "resource_type", "restaurant", "actor_email_snapshot", "created_at"]
    list_filter = ["resource_type", "action"]
    readonly_fields = [
        "restaurant",
        "actor",
        "actor_email_snapshot",
        "action",
        "resource_type",
        "resource_id",
        "metadata",
        "ip_address",
        "created_at",
    ]
