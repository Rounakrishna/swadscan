from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.services import record_audit_log
from apps.menu.models import AddonGroup, AddonOption, Category, DietaryType, MenuItem, SelectionType
from apps.orders.models import Order, OrderStatus
from apps.orders.services import place_public_order, transition_order_status
from apps.subscriptions.models import (
    BillingCycle,
    RestaurantSubscription,
    SubscriptionInvoice,
    SubscriptionPlan,
    SubscriptionStatus,
)
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class Command(BaseCommand):
    help = "Seed idempotent demo SaaS plans, restaurants, staff, menus, tables, and sample orders."

    @transaction.atomic
    def handle(self, *args, **options):
        now = timezone.now()

        # 1. SaaS Subscription Plans
        trial_plan, _ = SubscriptionPlan.objects.update_or_create(
            code="trial",
            defaults={
                "name": "7-Day Trial",
                "description": "Free 7-day onboarding trial with full QR ordering, KDS, and WhatsApp alerts.",
                "monthly_price": Decimal("0.00"),
                "yearly_price": Decimal("0.00"),
                "trial_days": 7,
                "max_tables": 10,
                "max_menu_items": 50,
                "max_staff": 6,
                "whatsapp_notifications_enabled": True,
                "kds_enabled": True,
                "analytics_enabled": True,
                "sort_order": 0,
            },
        )
        starter, _ = SubscriptionPlan.objects.update_or_create(
            code="starter",
            defaults={
                "name": "Starter",
                "description": "Essential QR ordering for cafes and single-hall bistros.",
                "monthly_price": Decimal("29.00"),
                "yearly_price": Decimal("290.00"),
                "max_tables": 10,
                "max_menu_items": 50,
                "max_staff": 6,
                "whatsapp_notifications_enabled": True,
                "kds_enabled": True,
                "analytics_enabled": True,
                "sort_order": 1,
            },
        )
        growth, _ = SubscriptionPlan.objects.update_or_create(
            code="growth",
            defaults={
                "name": "Growth",
                "description": "Full Kitchen Display, WhatsApp alerts, and analytics for busy dining rooms.",
                "monthly_price": Decimal("79.00"),
                "yearly_price": Decimal("790.00"),
                "max_tables": 40,
                "max_menu_items": 250,
                "max_staff": 25,
                "whatsapp_notifications_enabled": True,
                "kds_enabled": True,
                "analytics_enabled": True,
                "sort_order": 2,
            },
        )
        SubscriptionPlan.objects.update_or_create(
            code="enterprise",
            defaults={
                "name": "Enterprise",
                "description": "Multi-venue scale with expanded staff, table, and menu capacity.",
                "monthly_price": Decimal("199.00"),
                "yearly_price": Decimal("1990.00"),
                "max_tables": 200,
                "max_menu_items": 1500,
                "max_staff": 150,
                "whatsapp_notifications_enabled": True,
                "kds_enabled": True,
                "analytics_enabled": True,
                "sort_order": 3,
            },
        )

        # 2. SaaS Super Admin
        super_admin, created = User.objects.get_or_create(
            email="admin@dinepulse.io",
            defaults={
                "full_name": "DinePulse Platform Admin",
                "is_staff": True,
                "is_superuser": True,
                "is_platform_admin": True,
            },
        )
        if created:
            super_admin.set_password("AdminPass123!")
            super_admin.save(update_fields=["password"])

        # 3. Demo Restaurant 1: Saffron & Ember
        r1, _ = Restaurant.objects.update_or_create(
            slug="saffron-ember",
            defaults={
                "name": "Saffron & Ember",
                "description": "Wood-fired Mediterranean plates, sourdough flatbreads, and botanical mocktails.",
                "cuisine_type": "Mediterranean",
                "primary_color": "#EA580C",
                "currency": "USD",
                "currency_symbol": "$",
                "tax_rate_percent": Decimal("8.50"),
                "service_charge_percent": Decimal("5.00"),
                "whatsapp_enabled": True,
                "whatsapp_notify_phone": "+15550101001",
                "is_active": True,
                "accepting_orders": True,
            },
        )

        r1_users = [
            ("owner@saffron.demo", "Maya Lin", StaffRole.OWNER, True),
            ("manager@saffron.demo", "Julian Vance", StaffRole.MANAGER, True),
            ("kitchen@saffron.demo", "Chef Mateo", StaffRole.KITCHEN, True),
            ("waiter@saffron.demo", "Sofia Patel", StaffRole.WAITER, True),
        ]
        owner1 = None
        kitchen1 = None
        for email, full_name, role, is_def in r1_users:
            u, u_created = User.objects.get_or_create(email=email, defaults={"full_name": full_name})
            if u_created:
                u.set_password("DemoPass123!")
                u.save(update_fields=["password"])
            StaffMembership.objects.update_or_create(
                restaurant=r1,
                user=u,
                defaults={"role": role, "is_active": True, "is_default": is_def},
            )
            if role == StaffRole.OWNER:
                owner1 = u
            if role == StaffRole.KITCHEN:
                kitchen1 = u

        sub1, sub1_created = RestaurantSubscription.objects.get_or_create(
            restaurant=r1,
            defaults={
                "plan": growth,
                "status": SubscriptionStatus.ACTIVE,
                "billing_cycle": BillingCycle.MONTHLY,
                "current_period_start": now,
                "current_period_end": now + timedelta(days=30),
            },
        )
        if sub1_created:
            SubscriptionInvoice.objects.create(
                restaurant=r1,
                subscription=sub1,
                invoice_number="INV-DEMO-1001",
                plan_name_snapshot=growth.name,
                amount=growth.monthly_price,
                currency=r1.currency,
                status="PAID",
                billing_period_start=now,
                billing_period_end=now + timedelta(days=30),
            )

        # Tables for Restaurant 1
        r1_tables = []
        for idx, (tnum, sec, cap) in enumerate(
            [
                ("T-01", "Main Hall", 4),
                ("T-02", "Main Hall", 2),
                ("T-03", "Patio", 4),
                ("T-04", "Patio", 6),
                ("T-05", "Chef Counter", 2),
            ],
            start=1,
        ):
            tbl, _ = DiningTable.objects.get_or_create(
                restaurant=r1,
                table_number=tnum,
                defaults={
                    "section": sec,
                    "capacity": cap,
                    "qr_token": f"saffron-table-{idx:02d}-demo",
                },
            )
            r1_tables.append(tbl)

        # Menu for Restaurant 1
        cat_plates, _ = Category.objects.get_or_create(
            restaurant=r1,
            name="Woodfired Flatbreads",
            defaults={"description": "Fermented 48h sourdough baked at 850F.", "sort_order": 1},
        )
        cat_mains, _ = Category.objects.get_or_create(
            restaurant=r1,
            name="Charcoal Mains",
            defaults={"description": "Seasonal coastal and hearth dishes.", "sort_order": 2},
        )
        cat_drinks, _ = Category.objects.get_or_create(
            restaurant=r1,
            name="Botanical Drinks",
            defaults={"description": "Zero-proof craft infusions.", "sort_order": 3},
        )

        flatbread, _ = MenuItem.objects.get_or_create(
            restaurant=r1,
            category=cat_plates,
            name="Wild Mushroom & Truffle Flatbread",
            defaults={
                "description": "Roasted cremini, smoked scamorza, thyme, black truffle oil.",
                "price": Decimal("18.00"),
                "dietary_type": DietaryType.VEG,
                "prep_time_minutes": 14,
                "sort_order": 1,
            },
        )
        grp_crust, _ = AddonGroup.objects.get_or_create(
            restaurant=r1,
            menu_item=flatbread,
            name="Crust Style",
            defaults={
                "selection_type": SelectionType.SINGLE,
                "is_required": True,
                "min_select": 1,
                "max_select": 1,
                "sort_order": 1,
            },
        )
        opt_classic, _ = AddonOption.objects.get_or_create(
            restaurant=r1, group=grp_crust, name="Heritage Sourdough", defaults={"price_delta": Decimal("0.00")}
        )
        AddonOption.objects.get_or_create(
            restaurant=r1, group=grp_crust, name="Gluten-Free Almond Crust", defaults={"price_delta": Decimal("3.00")}
        )

        grp_toppings, _ = AddonGroup.objects.get_or_create(
            restaurant=r1,
            menu_item=flatbread,
            name="Extra Toppings",
            defaults={
                "selection_type": SelectionType.MULTI,
                "is_required": False,
                "min_select": 0,
                "max_select": 3,
                "sort_order": 2,
            },
        )
        opt_burrata, _ = AddonOption.objects.get_or_create(
            restaurant=r1, group=grp_toppings, name="Fresh Burrata", defaults={"price_delta": Decimal("4.00")}
        )
        AddonOption.objects.get_or_create(
            restaurant=r1, group=grp_toppings, name="Calabrian Chili Honey", defaults={"price_delta": Decimal("1.50")}
        )

        harissa_chicken, _ = MenuItem.objects.get_or_create(
            restaurant=r1,
            category=cat_mains,
            name="Charred Harissa Chicken",
            defaults={
                "description": "Free-range half chicken, preserved lemon jus, charred broccolini.",
                "price": Decimal("24.00"),
                "dietary_type": DietaryType.NON_VEG,
                "is_gluten_free": True,
                "is_spicy": True,
                "prep_time_minutes": 20,
                "sort_order": 1,
            },
        )
        cauliflower, _ = MenuItem.objects.get_or_create(
            restaurant=r1,
            category=cat_mains,
            name="Tahini Roasted Cauliflower",
            defaults={
                "description": "Pomegranate molasses, toasted pine nuts, herb zhug.",
                "price": Decimal("17.50"),
                "dietary_type": DietaryType.VEGAN,
                "is_gluten_free": True,
                "prep_time_minutes": 15,
                "sort_order": 2,
            },
        )
        spritz, _ = MenuItem.objects.get_or_create(
            restaurant=r1,
            category=cat_drinks,
            name="Blood Orange Rosemary Spritz",
            defaults={
                "description": "Sparkling Sicilian blood orange, charred rosemary, sea salt.",
                "price": Decimal("7.50"),
                "dietary_type": DietaryType.VEGAN,
                "is_gluten_free": True,
                "prep_time_minutes": 4,
                "sort_order": 1,
            },
        )

        # Sample Orders for Restaurant 1 (if none exist yet)
        if not Order.objects.for_tenant(r1).exists():
            o1, _ = place_public_order(
                qr_token=r1_tables[0].qr_token,
                validated_payload={
                    "customer_name": "Claire",
                    "items": [
                        {
                            "menu_item_id": flatbread.id,
                            "quantity": 1,
                            "addon_option_ids": [opt_classic.id, opt_burrata.id],
                        },
                        {"menu_item_id": spritz.id, "quantity": 2, "addon_option_ids": []},
                    ],
                },
                idempotency_key="seed-r1-ord-1",
            )
            transition_order_status(
                restaurant=r1,
                order_id=o1.id,
                target_status=OrderStatus.CONFIRMED,
                actor_user=owner1,
                actor_role=StaffRole.OWNER,
            )
            transition_order_status(
                restaurant=r1,
                order_id=o1.id,
                target_status=OrderStatus.PREPARING,
                actor_user=kitchen1,
                actor_role=StaffRole.KITCHEN,
            )
            transition_order_status(
                restaurant=r1,
                order_id=o1.id,
                target_status=OrderStatus.READY,
                actor_user=kitchen1,
                actor_role=StaffRole.KITCHEN,
            )
            transition_order_status(
                restaurant=r1,
                order_id=o1.id,
                target_status=OrderStatus.SERVED,
                actor_user=owner1,
                actor_role=StaffRole.OWNER,
            )

            o2, _ = place_public_order(
                qr_token=r1_tables[2].qr_token,
                validated_payload={
                    "customer_name": "Liam",
                    "special_instructions": "Extra lemon on the side",
                    "items": [
                        {"menu_item_id": harissa_chicken.id, "quantity": 1, "addon_option_ids": []},
                        {"menu_item_id": cauliflower.id, "quantity": 1, "addon_option_ids": []},
                    ],
                },
                idempotency_key="seed-r1-ord-2",
            )
            transition_order_status(
                restaurant=r1,
                order_id=o2.id,
                target_status=OrderStatus.PREPARING,
                actor_user=kitchen1,
                actor_role=StaffRole.KITCHEN,
            )

        # 4. Demo Restaurant 2: Bistro Verde (proves multi-tenant separation)
        r2, _ = Restaurant.objects.update_or_create(
            slug="bistro-verde",
            defaults={
                "name": "Bistro Verde",
                "description": "Handmade pasta and Tuscan wines.",
                "cuisine_type": "Italian",
                "primary_color": "#059669",
                "currency": "USD",
                "currency_symbol": "$",
                "tax_rate_percent": Decimal("7.00"),
                "service_charge_percent": Decimal("0.00"),
                "whatsapp_enabled": False,
            },
        )
        owner2, o2_created = User.objects.get_or_create(
            email="owner@bistro.demo",
            defaults={"full_name": "Elena Rossi"},
        )
        if o2_created:
            owner2.set_password("DemoPass123!")
            owner2.save(update_fields=["password"])
        StaffMembership.objects.update_or_create(
            restaurant=r2,
            user=owner2,
            defaults={"role": StaffRole.OWNER, "is_active": True, "is_default": True},
        )
        # Also give Saffron owner a secondary manager membership in Bistro Verde to test workspace switching
        StaffMembership.objects.update_or_create(
            restaurant=r2,
            user=owner1,
            defaults={"role": StaffRole.MANAGER, "is_active": True, "is_default": False},
        )
        RestaurantSubscription.objects.get_or_create(
            restaurant=r2,
            defaults={
                "plan": trial_plan,
                "status": SubscriptionStatus.TRIALING,
                "billing_cycle": BillingCycle.TRIAL,
                "current_period_start": now,
                "current_period_end": now + timedelta(days=7),
                "trial_ends_at": now + timedelta(days=7),
            },
        )
        t_bistro, _ = DiningTable.objects.get_or_create(
            restaurant=r2,
            table_number="V-01",
            defaults={"section": "Garden", "capacity": 4, "qr_token": "bistro-table-01-demo"},
        )
        cat_pasta, _ = Category.objects.get_or_create(restaurant=r2, name="Fresh Pasta")
        MenuItem.objects.get_or_create(
            restaurant=r2,
            category=cat_pasta,
            name="Cacio e Pepe",
            defaults={"price": Decimal("19.00"), "dietary_type": DietaryType.VEG},
        )

        record_audit_log(
            actor=super_admin,
            action="platform.seed_demo_completed",
            resource_type="System",
            metadata={"tenants": [r1.slug, r2.slug]},
        )

        self.stdout.write(self.style.SUCCESS("Demo data seeded successfully."))
        self.stdout.write("  Super Admin : admin@dinepulse.io / AdminPass123!")
        self.stdout.write("  R1 Owner    : owner@saffron.demo / DemoPass123!")
        self.stdout.write("  R1 Kitchen  : kitchen@saffron.demo / DemoPass123!")
        self.stdout.write("  R1 Waiter   : waiter@saffron.demo / DemoPass123!")
        self.stdout.write("  R2 Owner    : owner@bistro.demo / DemoPass123!")
        self.stdout.write(f"  R1 Table QR : /m/{r1_tables[0].qr_token}")
        self.stdout.write(f"  R2 Table QR : /m/{t_bistro.qr_token}")
