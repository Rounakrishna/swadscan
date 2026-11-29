from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.core.money import quantize_money
from apps.menu.models import AddonGroup, AddonOption, Category, MenuItem, SelectionType
from apps.notifications.models import NotificationLog, OutboxEvent
from apps.orders.models import IdempotencyRecord, Order, OrderItem, OrderItemAddon, OrderStatus
from apps.subscriptions.models import RestaurantSubscription, SubscriptionPlan
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole


class DomainModelConstraintTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(email="owner@alpha.test", password="Password123!", full_name="Alpha Owner")
        self.r1 = Restaurant.objects.create(name="Alpha Bistro", slug="alpha-bistro")
        self.r2 = Restaurant.objects.create(name="Beta Grill", slug="beta-grill")
        self.cat1 = Category.objects.create(restaurant=self.r1, name="Mains")
        self.cat2 = Category.objects.create(restaurant=self.r2, name="Mains")
        self.item1 = MenuItem.objects.create(restaurant=self.r1, category=self.cat1, name="Pasta", price=Decimal("14.50"))
        self.table1 = DiningTable.objects.create(restaurant=self.r1, table_number="T-01", capacity=4)

    def test_quantize_money_decimal(self):
        self.assertEqual(quantize_money("12.345"), Decimal("12.35"))
        self.assertEqual(quantize_money(10), Decimal("10.00"))

    def test_tenant_manager_isolates_records(self):
        MenuItem.objects.create(restaurant=self.r2, category=self.cat2, name="Burger", price=Decimal("12.00"))
        self.assertEqual(MenuItem.objects.for_tenant(self.r1).count(), 1)
        self.assertEqual(MenuItem.objects.for_tenant(self.r2).count(), 1)
        self.assertEqual(MenuItem.objects.for_tenant(self.r1).first().name, "Pasta")

    def test_negative_price_constraint_rejected(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                MenuItem.objects.create(
                    restaurant=self.r1,
                    category=self.cat1,
                    name="Bad Price",
                    price=Decimal("-1.00"),
                )

    def test_cross_tenant_category_validation_fails(self):
        item = MenuItem(restaurant=self.r1, category=self.cat2, name="Cross", price=Decimal("9.00"))
        with self.assertRaises(ValidationError):
            item.full_clean()

    def test_addon_group_bounds_constraint(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                AddonGroup.objects.create(
                    restaurant=self.r1,
                    menu_item=self.item1,
                    name="Invalid Bounds",
                    selection_type=SelectionType.MULTI,
                    min_select=3,
                    max_select=2,
                )

    def test_unique_table_number_per_restaurant_only(self):
        DiningTable.objects.create(restaurant=self.r2, table_number="T-01", capacity=2)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                DiningTable.objects.create(restaurant=self.r1, table_number="T-01", capacity=6)

    def test_table_qr_token_rotation(self):
        old_token = self.table1.qr_token
        new_token = self.table1.rotate_qr_token()
        self.assertNotEqual(old_token, new_token)

    def test_order_and_snapshot_models(self):
        group = AddonGroup.objects.create(
            restaurant=self.r1,
            menu_item=self.item1,
            name="Size",
            selection_type=SelectionType.SINGLE,
            is_required=True,
            min_select=1,
            max_select=1,
        )
        opt = AddonOption.objects.create(restaurant=self.r1, group=group, name="Large", price_delta=Decimal("3.00"))
        order = Order.objects.create(
            restaurant=self.r1,
            table=self.table1,
            order_number="ORD-1001",
            status=OrderStatus.PENDING,
            subtotal_amount=Decimal("17.50"),
            tax_amount=Decimal("0.88"),
            total_amount=Decimal("18.38"),
        )
        oi = OrderItem.objects.create(
            restaurant=self.r1,
            order=order,
            menu_item=self.item1,
            item_name_snapshot="Pasta",
            unit_price_snapshot=Decimal("14.50"),
            addons_unit_total=Decimal("3.00"),
            quantity=1,
            line_total=Decimal("17.50"),
        )
        OrderItemAddon.objects.create(
            restaurant=self.r1,
            order_item=oi,
            addon_option=opt,
            group_name_snapshot="Size",
            addon_name_snapshot="Large",
            price_delta_snapshot=Decimal("3.00"),
        )
        IdempotencyRecord.objects.create(restaurant=self.r1, key="idem-1", request_hash="abc", order=order)
        outbox = OutboxEvent.objects.create(
            restaurant=self.r1,
            event_type="ORDER_CREATED",
            aggregate_id=order.id,
            payload={"order_id": str(order.id)},
        )
        NotificationLog.objects.create(
            restaurant=self.r1,
            outbox_event=outbox,
            order=order,
            event_type="ORDER_CREATED",
        )
        AuditLog.objects.create(
            restaurant=self.r1,
            actor=self.owner,
            actor_email_snapshot=self.owner.email,
            action="order.created",
            resource_type="Order",
            resource_id=str(order.id),
        )
        StaffMembership.objects.create(restaurant=self.r1, user=self.owner, role=StaffRole.OWNER)
        plan = SubscriptionPlan.objects.create(code="starter", name="Starter", monthly_price=Decimal("29.00"))
        RestaurantSubscription.objects.create(
            restaurant=self.r1,
            plan=plan,
            current_period_end=timezone.now() + timezone.timedelta(days=30),
        )
        self.assertTrue(order.can_transition_to(OrderStatus.CONFIRMED))
        self.assertFalse(order.can_transition_to(OrderStatus.SERVED))
