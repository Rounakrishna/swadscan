from django.contrib import admin

from .models import IdempotencyRecord, Order, OrderItem, OrderItemAddon


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["order_number", "restaurant", "table", "status", "total_amount", "created_at"]
    list_filter = ["status"]
    search_fields = ["order_number", "public_token"]


@admin.register(OrderItem)
class OrderItemAdmin(admin.ModelAdmin):
    list_display = ["order", "item_name_snapshot", "quantity", "unit_price_snapshot", "line_total"]


@admin.register(OrderItemAddon)
class OrderItemAddonAdmin(admin.ModelAdmin):
    list_display = ["order_item", "group_name_snapshot", "addon_name_snapshot", "price_delta_snapshot"]


@admin.register(IdempotencyRecord)
class IdempotencyRecordAdmin(admin.ModelAdmin):
    list_display = ["restaurant", "key", "order", "created_at"]
