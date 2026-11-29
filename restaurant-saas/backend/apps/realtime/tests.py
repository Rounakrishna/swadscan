from decimal import Decimal

import pytest
from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User
from apps.menu.models import Category, MenuItem
from apps.orders.models import OrderStatus
from apps.orders.services import place_public_order, transition_order_status
from apps.tables.models import DiningTable
from apps.tenants.models import Restaurant, StaffMembership, StaffRole
from config.asgi import application


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_websocket_tenant_isolation_and_live_order_updates(settings):
    settings.CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }
    def _seed():
        owner1 = User.objects.create_user(email="ws_o1@test.io", password="Password123!", full_name="WS O1")
        kitchen1 = User.objects.create_user(email="ws_k1@test.io", password="Password123!", full_name="WS K1")
        owner2 = User.objects.create_user(email="ws_o2@test.io", password="Password123!", full_name="WS O2")

        r1 = Restaurant.objects.create(name="WS Alpha", slug="ws-alpha")
        r2 = Restaurant.objects.create(name="WS Beta", slug="ws-beta")

        StaffMembership.objects.create(restaurant=r1, user=owner1, role=StaffRole.OWNER, is_default=True)
        StaffMembership.objects.create(restaurant=r1, user=kitchen1, role=StaffRole.KITCHEN, is_default=True)
        StaffMembership.objects.create(restaurant=r2, user=owner2, role=StaffRole.OWNER, is_default=True)

        table = DiningTable.objects.create(restaurant=r1, table_number="T-10")
        cat = Category.objects.create(restaurant=r1, name="Mains")
        item = MenuItem.objects.create(restaurant=r1, category=cat, name="Ramen", price=Decimal("15.00"))
        return owner1, kitchen1, owner2, r1, r2, table, item

    owner1, kitchen1, owner2, r1, r2, table, item = await sync_to_async(_seed)()

    owner1_token = str(AccessToken.for_user(owner1))
    kitchen1_token = str(AccessToken.for_user(kitchen1))
    owner2_token = str(AccessToken.for_user(owner2))

    # Unauthenticated connection rejected
    anon_comm = WebsocketCommunicator(application, "/ws/orders/")
    connected, _ = await anon_comm.connect()
    assert not connected

    # Cross-tenant connection from owner2 targeting r1 rejected
    cross_comm = WebsocketCommunicator(
        application,
        f"/ws/orders/?token={owner2_token}&restaurant_id={r1.id}",
    )
    connected_cross, _ = await cross_comm.connect()
    assert not connected_cross

    # Owner1 connects to orders board & Kitchen1 connects to KDS
    orders_comm = WebsocketCommunicator(
        application,
        f"/ws/orders/?token={owner1_token}&restaurant_id={r1.id}",
    )
    kds_comm = WebsocketCommunicator(
        application,
        f"/ws/kds/?token={kitchen1_token}&restaurant_id={r1.id}",
    )
    assert (await orders_comm.connect())[0]
    assert (await kds_comm.connect())[0]

    ready_orders = await orders_comm.receive_json_from()
    ready_kds = await kds_comm.receive_json_from()
    assert ready_orders["event"] == "connection.ready"
    assert ready_kds["event"] == "connection.ready"

    # Place public order -> both orders board and KDS receive order.created immediately
    def _place():
        return place_public_order(
            qr_token=table.qr_token,
            validated_payload={
                "customer_name": "Dana",
                "items": [{"menu_item_id": item.id, "quantity": 1, "addon_option_ids": []}],
            },
            idempotency_key="ws-idem-1",
        )

    order, created = await sync_to_async(_place)()
    assert created

    ev_orders = await orders_comm.receive_json_from()
    ev_kds = await kds_comm.receive_json_from()
    assert ev_orders["event"] == "order.created"
    assert ev_kds["event"] == "order.created"
    assert ev_orders["order"]["id"] == str(order.id)

    # Customer connects to order tracker WS
    cust_comm = WebsocketCommunicator(
        application,
        f"/ws/public/orders/{order.public_token}/",
    )
    assert (await cust_comm.connect())[0]
    cust_ready = await cust_comm.receive_json_from()
    assert cust_ready["event"] == "connection.ready"

    # Kitchen transitions order to PREPARING -> customer & staff receive order.updated
    def _prep():
        return transition_order_status(
            restaurant=r1,
            order_id=order.id,
            target_status=OrderStatus.PREPARING,
            actor_user=kitchen1,
            actor_role=StaffRole.KITCHEN,
        )

    await sync_to_async(_prep)()
    cust_ev = await cust_comm.receive_json_from()
    assert cust_ev["event"] == "order.updated"
    assert cust_ev["order"]["status"] == OrderStatus.PREPARING

    # Invalid public token rejected
    bad_cust = WebsocketCommunicator(application, "/ws/public/orders/does-not-exist/")
    assert not (await bad_cust.connect())[0]

    await orders_comm.disconnect()
    await kds_comm.disconnect()
    await cust_comm.disconnect()
