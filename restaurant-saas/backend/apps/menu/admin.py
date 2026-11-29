from django.contrib import admin

from .models import AddonGroup, AddonOption, Category, MenuItem


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "restaurant", "sort_order", "is_active"]
    list_filter = ["is_active"]


@admin.register(MenuItem)
class MenuItemAdmin(admin.ModelAdmin):
    list_display = ["name", "restaurant", "category", "price", "dietary_type", "is_available"]
    list_filter = ["dietary_type", "is_available"]


@admin.register(AddonGroup)
class AddonGroupAdmin(admin.ModelAdmin):
    list_display = ["name", "menu_item", "selection_type", "is_required", "min_select", "max_select"]


@admin.register(AddonOption)
class AddonOptionAdmin(admin.ModelAdmin):
    list_display = ["name", "group", "price_delta", "is_available"]
