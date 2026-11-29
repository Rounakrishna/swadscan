from django.contrib import admin

from .models import NotificationLog, OutboxEvent


@admin.register(OutboxEvent)
class OutboxEventAdmin(admin.ModelAdmin):
    list_display = ["event_type", "restaurant", "status", "attempts", "next_retry_at", "created_at"]
    list_filter = ["status", "event_type"]


@admin.register(NotificationLog)
class NotificationLogAdmin(admin.ModelAdmin):
    list_display = ["event_type", "restaurant", "channel", "recipient", "status", "attempt_count", "created_at"]
    list_filter = ["status", "channel"]
