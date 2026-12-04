from decimal import Decimal

LEGACY_CODE_RENAMES = {
    "starter": "essential",
    "enterprise": "custom-digital-solutions",
}

SWADSCAN_PLAN_SPECS = [
    {
        "code": "trial",
        "name": "7-Day Trial",
        "description": "Free 7-day onboarding trial with digital QR ordering, dashboard access, and real-time kitchen sync.",
        "monthly_price": Decimal("0.00"),
        "yearly_price": Decimal("0.00"),
        "trial_days": 7,
        "max_tables": 5,
        "max_menu_items": 50,
        "max_staff": 5,
        "weekly_scan_limit": 500,
        "customer_data_enabled": False,
        "whatsapp_notifications_enabled": True,
        "kds_enabled": True,
        "analytics_enabled": True,
        "is_recommended": False,
        "is_custom": False,
        "badge_text": "7-DAY FREE TRIAL",
        "is_active": True,
        "sort_order": 0,
        "features": [
            {"label": "QR codes for up to 5 tables", "included": True},
            {"label": "Restaurant dashboard access", "included": True},
            {"label": "500 customer scans per week", "included": True},
            {"label": "Digital menu management", "included": True},
            {"label": "Auto-expires after 7 days (QR & data stay saved)", "included": True},
        ],
    },
    {
        "code": "essential",
        "name": "Essential",
        "description": "Everything you need to take your restaurant menu digital.",
        "monthly_price": Decimal("499.00"),
        "yearly_price": Decimal("4990.00"),
        "trial_days": 0,
        "max_tables": 5,
        "max_menu_items": 100,
        "max_staff": 6,
        "weekly_scan_limit": 500,
        "customer_data_enabled": False,
        "whatsapp_notifications_enabled": True,
        "kds_enabled": True,
        "analytics_enabled": True,
        "is_recommended": False,
        "is_custom": False,
        "badge_text": "",
        "is_active": True,
        "sort_order": 1,
        "features": [
            {"label": "QR codes for up to 5 tables", "included": True},
            {"label": "Restaurant dashboard access", "included": True},
            {"label": "500 customer scans per week", "included": True},
            {"label": "Digital menu management", "included": True},
            {"label": "Update menu items and prices", "included": True},
            {"label": "Customer details collection not available", "included": False},
            {"label": "Customer data access not included", "included": False},
        ],
    },
    {
        "code": "growth",
        "name": "Growth",
        "description": "More reach, more insights and deeper customer engagement.",
        "monthly_price": Decimal("799.00"),
        "yearly_price": Decimal("7990.00"),
        "trial_days": 0,
        "max_tables": 25,
        "max_menu_items": 250,
        "max_staff": 25,
        "weekly_scan_limit": 2000,
        "customer_data_enabled": True,
        "whatsapp_notifications_enabled": True,
        "kds_enabled": True,
        "analytics_enabled": True,
        "is_recommended": True,
        "is_custom": False,
        "badge_text": "RECOMMENDED",
        "is_active": True,
        "sort_order": 2,
        "features": [
            {"label": "QR codes for up to 25 tables", "included": True},
            {"label": "Full restaurant dashboard access", "included": True},
            {"label": "2,000 customer scans per week", "included": True},
            {"label": "Customer details collection enabled", "included": True},
            {"label": "Access to collected customer data", "included": True},
            {"label": "Digital menu management", "included": True},
            {"label": "Update menu items and prices", "included": True},
        ],
    },
    {
        "code": "custom-digital-solutions",
        "name": "Custom Digital Solutions",
        "description": "Need more than a digital menu? Build a stronger online presence with customized digital services designed around your business.",
        "monthly_price": Decimal("0.00"),
        "yearly_price": Decimal("0.00"),
        "trial_days": 0,
        "max_tables": 200,
        "max_menu_items": 1500,
        "max_staff": 150,
        "weekly_scan_limit": 10000,
        "customer_data_enabled": True,
        "whatsapp_notifications_enabled": True,
        "kds_enabled": True,
        "analytics_enabled": True,
        "is_recommended": False,
        "is_custom": True,
        "badge_text": "MADE FOR YOUR BRAND",
        "is_active": True,
        "sort_order": 3,
        "features": [
            {"label": "Website Design & Development", "included": True},
            {"label": "Search Engine Optimization", "included": True},
            {"label": "Social Media Content", "included": True},
            {"label": "Advertising Campaigns", "included": True},
            {"label": "Digital Marketing", "included": True},
            {"label": "Custom Digital Solutions", "included": True},
            {"label": "BONUS: Free AI Google Review Standee worth ₹749", "included": True},
        ],
    },
]


def apply_swadscan_plan_specs(plan_model):
    """Rename legacy starter/enterprise codes cleanly and upsert the 4 SwadScan plans."""
    for old_code, new_code in LEGACY_CODE_RENAMES.items():
        if (
            plan_model.objects.filter(code=old_code).exists()
            and not plan_model.objects.filter(code=new_code).exists()
        ):
            plan_model.objects.filter(code=old_code).update(code=new_code)

    result = {}
    for spec in SWADSCAN_PLAN_SPECS:
        defaults = {k: v for k, v in spec.items() if k != "code"}
        plan, _ = plan_model.objects.update_or_create(
            code=spec["code"],
            defaults=defaults,
        )
        result[spec["code"]] = plan
    return result
