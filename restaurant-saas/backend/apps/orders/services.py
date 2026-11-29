import hashlib
import json
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from apps.audit.services import record_audit_log
from apps.core.money import ZERO, quantize_money
from apps.menu.models import AddonGroup, AddonOption, MenuItem, SelectionType
from apps.notifications.outbox import create_order_notification_outbox
from apps.realtime.broadcaster import broadcast_order_event
from apps.subscriptions.models import RestaurantSubscription, SubscriptionStatus
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffRole

from .models import (
    IdempotencyRecord,
    Order,
    OrderItem,
    OrderItemAddon,
    OrderStatus,
)
from .serializers import OrderSerializer


class ConflictError(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Idempotency key conflict."
    default_code = "conflict"


ROLE_ALLOWED_TARGET_STATUSES: dict[str, set[str]] = {
    StaffRole.OWNER: {
        OrderStatus.CONFIRMED,
        OrderStatus.PREPARING,
        OrderStatus.READY,
        OrderStatus.SERVED,
        OrderStatus.CANCELLED,
    },
    StaffRole.MANAGER: {
        OrderStatus.CONFIRMED,
        OrderStatus.PREPARING,
        OrderStatus.READY,
        OrderStatus.SERVED,
        OrderStatus.CANCELLED,
    },
    StaffRole.KITCHEN: {
        OrderStatus.PREPARING,
        OrderStatus.READY,
    },
    StaffRole.WAITER: {
        OrderStatus.CONFIRMED,
        OrderStatus.SERVED,
    },
}


def compute_request_hash(qr_token: str, payload: dict) -> str:
    canonical = json.dumps(
        {
            "qr_token": qr_token,
            "customer_name": payload.get("customer_name", ""),
            "customer_phone": payload.get("customer_phone", ""),
            "special_instructions": payload.get("special_instructions", ""),
            "items": [
                {
                    "menu_item_id": str(item["menu_item_id"]),
                    "quantity": int(item["quantity"]),
                    "addon_option_ids": sorted(str(a) for a in item.get("addon_option_ids", [])),
                    "notes": item.get("notes", ""),
                }
                for item in payload["items"]
            ],
        },
        sort_keys=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _next_order_number(restaurant: Restaurant) -> str:
    last_count = Order.objects.for_tenant(restaurant).count()
    candidate_num = 1001 + last_count
    while Order.objects.for_tenant(restaurant).filter(order_number=f"ORD-{candidate_num}").exists():
        candidate_num += 1
    return f"ORD-{candidate_num}"


@transaction.atomic
def place_public_order(
    *,
    qr_token: str,
    validated_payload: dict,
    idempotency_key: str = "",
    request=None,
) -> tuple[Order, bool]:
    """
    Create a dine-in order atomically with strict tenant scoping, server-computed
    Decimal prices/snapshots, addon bounds checks, idempotency protection, and
    transactional outbox event creation.
    Returns (order, created).
    """
    table = (
        DiningTable.objects.select_related("restaurant")
        .filter(qr_token=qr_token)
        .first()
    )
    if table is None:
        raise NotFound("Invalid or expired QR code.")

    # Serialize per restaurant for idempotency check and order number sequence safety
    restaurant = Restaurant.objects.select_for_update().get(pk=table.restaurant_id)

    if not restaurant.is_active or not table.is_active:
        raise PermissionDenied("This table or restaurant is currently unavailable.")
    if not restaurant.accepting_orders:
        raise PermissionDenied("This restaurant is not accepting QR orders at the moment.")

    sub = RestaurantSubscription.objects.filter(restaurant=restaurant).first()
    if sub is not None and sub.status in {SubscriptionStatus.CANCELLED, SubscriptionStatus.PAST_DUE}:
        raise PermissionDenied("Ordering is disabled due to an inactive restaurant subscription.")

    request_hash = compute_request_hash(qr_token, validated_payload)
    if idempotency_key:
        existing_record = (
            IdempotencyRecord.objects.select_related("order")
            .filter(restaurant=restaurant, key=idempotency_key)
            .first()
        )
        if existing_record is not None:
            if existing_record.request_hash != request_hash:
                raise ConflictError(
                    "Idempotency-Key was already used with a different order payload."
                )
            order = (
                Order.objects.select_related("restaurant", "table")
                .prefetch_related("items__addons")
                .get(pk=existing_record.order_id)
            )
            return order, False

    items_input = validated_payload["items"]
    requested_item_ids = {item["menu_item_id"] for item in items_input}

    menu_items_by_id = {
        mi.id: mi
        for mi in MenuItem.objects.for_tenant(restaurant)
        .select_related("category")
        .prefetch_related("addon_groups__options")
        .filter(id__in=requested_item_ids)
    }

    if len(menu_items_by_id) != len(requested_item_ids):
        raise ValidationError({"items": "One or more menu items were not found for this restaurant."})

    prepared_lines = []
    subtotal = ZERO

    for item_in in items_input:
        mi = menu_items_by_id[item_in["menu_item_id"]]
        if not mi.is_available or not mi.category.is_active:
            raise ValidationError(
                {"items": f"'{mi.name}' is currently unavailable and cannot be ordered."}
            )

        selected_ids = list(dict.fromkeys(item_in.get("addon_option_ids", [])))
        groups_by_id: dict = {}
        options_by_id: dict = {}
        for grp in mi.addon_groups.all():
            groups_by_id[grp.id] = grp
            for opt in grp.options.all():
                options_by_id[opt.id] = opt

        selected_by_group: dict = {gid: [] for gid in groups_by_id}
        selected_options: list[AddonOption] = []
        for opt_id in selected_ids:
            opt = options_by_id.get(opt_id)
            if opt is None or opt.restaurant_id != restaurant.id:
                raise ValidationError(
                    {"items": f"Invalid addon option '{opt_id}' for '{mi.name}'."}
                )
            if not opt.is_available:
                raise ValidationError(
                    {"items": f"Addon '{opt.name}' for '{mi.name}' is currently unavailable."}
                )
            selected_by_group[opt.group_id].append(opt)
            selected_options.append(opt)

        for gid, grp in groups_by_id.items():
            chosen_count = len(selected_by_group[gid])
            if grp.is_required and chosen_count < max(1, grp.min_select):
                raise ValidationError(
                    {"items": f"'{mi.name}' requires selecting at least {max(1, grp.min_select)} option(s) for '{grp.name}'."}
                )
            if chosen_count < grp.min_select:
                raise ValidationError(
                    {"items": f"'{mi.name}' requires at least {grp.min_select} option(s) for '{grp.name}'."}
                )
            if chosen_count > grp.max_select or (
                grp.selection_type == SelectionType.SINGLE and chosen_count > 1
            ):
                raise ValidationError(
                    {"items": f"'{mi.name}' allows at most {grp.max_select} option(s) for '{grp.name}'."}
                )

        addons_unit_total = sum((opt.price_delta for opt in selected_options), ZERO)
        addons_unit_total = quantize_money(addons_unit_total)
        unit_price = quantize_money(mi.price)
        quantity = int(item_in["quantity"])
        line_total = quantize_money((unit_price + addons_unit_total) * quantity)
        subtotal = quantize_money(subtotal + line_total)

        prepared_lines.append(
            {
                "menu_item": mi,
                "quantity": quantity,
                "unit_price": unit_price,
                "addons_unit_total": addons_unit_total,
                "line_total": line_total,
                "notes": item_in.get("notes", ""),
                "selected_options": selected_options,
                "groups_by_id": groups_by_id,
            }
        )

    tax_amount = quantize_money(subtotal * restaurant.tax_rate_percent / Decimal("100.00"))
    service_charge_amount = quantize_money(
        subtotal * restaurant.service_charge_percent / Decimal("100.00")
    )
    total_amount = quantize_money(subtotal + tax_amount + service_charge_amount)

    order = Order.objects.create(
        restaurant=restaurant,
        table=table,
        order_number=_next_order_number(restaurant),
        status=OrderStatus.PENDING,
        customer_name=validated_payload.get("customer_name", "").strip(),
        customer_phone=validated_payload.get("customer_phone", "").strip(),
        special_instructions=validated_payload.get("special_instructions", "").strip(),
        currency_snapshot=restaurant.currency,
        tax_rate_snapshot=restaurant.tax_rate_percent,
        service_charge_rate_snapshot=restaurant.service_charge_percent,
        subtotal_amount=subtotal,
        tax_amount=tax_amount,
        service_charge_amount=service_charge_amount,
        total_amount=total_amount,
    )

    for line in prepared_lines:
        mi = line["menu_item"]
        order_item = OrderItem.objects.create(
            restaurant=restaurant,
            order=order,
            menu_item=mi,
            item_name_snapshot=mi.name,
            unit_price_snapshot=line["unit_price"],
            addons_unit_total=line["addons_unit_total"],
            quantity=line["quantity"],
            line_total=line["line_total"],
            notes=line["notes"],
        )
        for opt in line["selected_options"]:
            grp: AddonGroup = line["groups_by_id"][opt.group_id]
            OrderItemAddon.objects.create(
                restaurant=restaurant,
                order_item=order_item,
                addon_option=opt,
                group_name_snapshot=grp.name,
                addon_name_snapshot=opt.name,
                price_delta_snapshot=quantize_money(opt.price_delta),
            )

    if idempotency_key:
        IdempotencyRecord.objects.create(
            restaurant=restaurant,
            key=idempotency_key,
            request_hash=request_hash,
            order=order,
        )

    record_audit_log(
        restaurant=restaurant,
        action="order.created",
        resource_type="Order",
        resource_id=order.id,
        metadata={
            "order_number": order.order_number,
            "table_number": table.table_number,
            "total_amount": str(total_amount),
        },
        request=request,
    )

    create_order_notification_outbox(order=order, event_type="ORDER_CREATED")

    order = (
        Order.objects.select_related("restaurant", "table")
        .prefetch_related("items__addons")
        .get(pk=order.pk)
    )
    serialized = OrderSerializer(order).data

    transaction.on_commit(lambda: broadcast_order_event("order.created", serialized))
    return order, True


@transaction.atomic
def transition_order_status(
    *,
    restaurant: Restaurant,
    order_id,
    target_status: str,
    actor_user,
    actor_role: str,
    cancellation_reason: str = "",
    request=None,
) -> Order:
    order = (
        Order.objects.select_for_update()
        .select_related("restaurant", "table")
        .filter(restaurant=restaurant, pk=order_id)
        .first()
    )
    if order is None:
        raise NotFound("Order not found in your restaurant.")

    allowed_for_role = ROLE_ALLOWED_TARGET_STATUSES.get(actor_role, set())
    if target_status not in allowed_for_role:
        raise PermissionDenied(
            f"Role '{actor_role}' is not permitted to transition orders to '{target_status}'."
        )

    if not order.can_transition_to(target_status):
        raise ValidationError(
            {"status": f"Cannot transition order from '{order.status}' to '{target_status}'."}
        )

    now = timezone.now()
    previous_status = order.status
    order.status = target_status
    order.handled_by = actor_user

    if target_status == OrderStatus.CONFIRMED:
        order.confirmed_at = now
    elif target_status == OrderStatus.PREPARING:
        order.preparing_at = now
    elif target_status == OrderStatus.READY:
        order.ready_at = now
    elif target_status == OrderStatus.SERVED:
        order.served_at = now
    elif target_status == OrderStatus.CANCELLED:
        order.cancelled_at = now
        order.cancellation_reason = cancellation_reason.strip()

    order.save()

    record_audit_log(
        restaurant=restaurant,
        actor=actor_user,
        action="order.status_changed",
        resource_type="Order",
        resource_id=order.id,
        metadata={
            "order_number": order.order_number,
            "from_status": previous_status,
            "to_status": target_status,
            "cancellation_reason": order.cancellation_reason,
        },
        request=request,
    )

    if target_status in {OrderStatus.READY, OrderStatus.CANCELLED} and order.customer_phone:
        create_order_notification_outbox(
            order=order,
            event_type=f"ORDER_{target_status}",
            extra_payload={"previous_status": previous_status},
        )

    refreshed = (
        Order.objects.select_related("restaurant", "table")
        .prefetch_related("items__addons")
        .get(pk=order.pk)
    )
    serialized = OrderSerializer(refreshed).data
    transaction.on_commit(lambda: broadcast_order_event("order.updated", serialized))
    return refreshed
