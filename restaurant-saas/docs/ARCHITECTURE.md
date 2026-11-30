# Architecture Overview

## 1. Modular Monolith Design

All domain modules reside under `backend/apps/` with clear boundaries and explicit service contracts:

- `core`: Abstract `UUIDModel`, `TimeStampedModel`, `TenantScopedModel`, `TenantQuerySet`, custom DRF exception handler, decimal rounding helpers, healthcheck API.
- `accounts`: Custom `User` model (`email` login, `is_platform_admin`), JWT auth with short-lived access tokens and `HttpOnly` rotating refresh cookies.
- `tenants`: `Restaurant` tenant entity, `StaffMembership` (`OWNER`, `MANAGER`, `KITCHEN`, `WAITER`), server-side tenant context resolution (`TenantContextMiddleware` + DRF permission/mixin enforcement), staff management APIs.
- `subscriptions`: `SubscriptionPlan`, `RestaurantSubscription`, `SubscriptionInvoice`, plan limit enforcement (tables, menu items, staff, feature flags), Super Admin tenant management.
- `menu`: `Category`, `MenuItem`, `AddonGroup`, `AddonOption` with PostgreSQL constraints and cross-tenant integrity validation.
- `tables`: `DiningTable` with opaque cryptographically-random QR tokens (`qr_token`), rotation support, and QR SVG/PNG rendering.
- `orders`: `Order`, `OrderItem`, `OrderItemAddon`, `IdempotencyRecord`, server-side price calculation and snapshots, atomic status transitions, transactional outbox creation.
- `realtime`: Django Channels ASGI consumers for Restaurant Order Board, Kitchen Display System (KDS), and Customer Order Status tracking.
- `notifications`: Transactional `OutboxEvent` + `NotificationLog`, Celery async worker & Beat sweepers, Meta WhatsApp Cloud API HTTP client, exponential backoff retries, manual retry endpoint.
- `analytics`: Tenant operational/revenue metrics and Super Admin SaaS metrics.
- `audit`: Immutable `AuditLog` entries for sensitive mutations across tenants and platform admin.

## 2. Multi-Tenancy Isolation Model

Shared database, shared schema with strict server-side `restaurant_id` isolation:

1. **No client-supplied `restaurant_id` trust**: Authenticated staff requests resolve `restaurant` solely from verified `StaffMembership` records for `request.user` (with optional `X-Restaurant-Id` header checked against active memberships). Public QR endpoints resolve `restaurant` solely from `DiningTable.qr_token`.
2. **Manager & ViewSet Enforcement**: Every tenant-scoped model uses `TenantManager` (`for_tenant(restaurant)`). ViewSets inherit `TenantScopedViewSetMixin` which binds `get_queryset()` to `request.tenant` and injects `restaurant=request.tenant` on `perform_create()`.
3. **Cross-Tenant FK Validation**: Model `clean()` methods and DRF serializers verify that referenced `Category`, `MenuItem`, `AddonGroup`, `DiningTable`, etc. share the exact same `restaurant_id`.
4. **WebSocket Channel Isolation**: Channel group names include `restaurant.id` (`tenant_{restaurant_id}_orders`, `tenant_{restaurant_id}_kds`), and consumers validate JWT + active `StaffMembership` before joining groups. Customer WebSocket channels are scoped strictly to the unique `Order.public_token`.

## 3. Transactional Outbox Pattern

```
[Order Create / Status Update]
   └─ @transaction.atomic
        ├─ Save Order + OrderItems + Price Snapshots
        ├─ Save AuditLog
        ├─ Save OutboxEvent (PENDING) + NotificationLog (PENDING)
        └─ transaction.on_commit ->
             ├─ Broadcast WebSocket message via Channel Layer
             └─ Enqueue Celery task dispatch_outbox_event(outbox_id)

[Celery Worker]
   └─ @transaction.atomic + select_for_update(skip_locked=True)
        ├─ Mark OutboxEvent PROCESSING
        ├─ Call Meta WhatsApp Cloud API
        └─ Update NotificationLog (SENT / FAILED / SKIPPED) & OutboxEvent (DONE / RETRY / FAILED)
```

## 4. How Redis, Celery Worker & Celery Beat (Cron) Work Together

Although all HTTP APIs live in Django and the UI lives in React, **real-time WebSockets**, **background WhatsApp alerts**, and **scheduled jobs** rely on three supporting components: **Redis (or Memurai on Windows)**, **Celery Worker**, and **Celery Beat (Cron)**.

### A. Redis — Three Separate Logical Databases (`0`, `1`, `2`)
Configured in `backend/config/settings/base.py`:

| Redis URL | DB Index | Used By | Purpose |
| :--- | :--- | :--- | :--- |
| `REDIS_URL=redis://localhost:6379/0` | **DB 0** | **Django Channels (`CHANNEL_LAYERS`) & `CACHES`** | Acts as the real-time pub/sub message bus between Daphne/views and active WebSocket clients (`ws/orders/`, `ws/kds/`, `ws/public/orders/<token>/`). |
| `CELERY_BROKER_URL=redis://localhost:6379/1` | **DB 1** | **Celery Task Queue (Broker)** | Holds pending background jobs (e.g., `dispatch_outbox_event(outbox_id)`) until a Celery Worker picks them up. |
| `CELERY_RESULT_BACKEND=redis://localhost:6379/2` | **DB 2** | **Celery Result Store** | Stores task execution state/return values (`SENT`, `SKIPPED`, count swept, etc.). |

### B. Where Redis Is Used in Real-Time WebSockets (`apps/realtime/`)
1. **Client Connects (`apps/realtime/consumers.py`)**:
   - Staff Dashboard opens `ws/orders/?token=...&restaurant_id=...` -> `StaffOrderBoardConsumer` verifies JWT + membership and calls `channel_layer.group_add("tenant_<id>_orders", channel_name)` in **Redis DB 0**.
   - Kitchen Display opens `ws/kds/...` -> joins `"tenant_<id>_kds"`.
   - Guest Tracker opens `ws/public/orders/<public_token>/` -> joins `"order_<public_token>"`.
2. **Order Placed / Updated (`apps/orders/services.py` -> `apps/realtime/broadcaster.py`)**:
   - Inside `@transaction.atomic`, PostgreSQL commits the new order or status change.
   - `transaction.on_commit(...)` fires **only after PostgreSQL commit succeeds**, calling `broadcast_order_event()`.
   - `broadcast_order_event()` pushes the JSON payload via `channel_layer.group_send(...)` into **Redis DB 0**, which immediately delivers it to all subscribed Daphne WebSocket consumers -> React UI updates instantly without polling.

### C. Where Celery Worker Is Used (`apps/notifications/`)
Meta WhatsApp Cloud API is an external HTTP service that can be slow (`1-3s`) or temporarily down. Calling it directly inside the checkout HTTP request would make guest ordering slow or fragile. Instead:
1. **Transactional Outbox Write (`apps/notifications/outbox.py`)**:
   - Inside the exact same `@transaction.atomic` block that saves the `Order`, Django creates an `OutboxEvent` (`PENDING`) and `NotificationLog` (`PENDING`) row in PostgreSQL.
   - On commit (`transaction.on_commit`), Django calls `dispatch_outbox_event.delay(outbox_id)`, which pushes a lightweight task ID message into **Redis DB 1**.
2. **Async Execution (`apps/notifications/tasks.py`)**:
   - The **Celery Worker** process (`celery -A config worker`) pulls the job from **Redis DB 1**, locks the `OutboxEvent` row in PostgreSQL (`select_for_update(skip_locked=True)`), calls `WhatsAppCloudClient.send_template_message()` (`apps/notifications/whatsapp.py`), and updates `NotificationLog` (`SENT`, `SKIPPED`, or `FAILED`).
   - If Meta returns a transient error (`429` or `5xx` or network timeout), Celery schedules an exponential backoff retry (`30s`, `60s`, `120s`, `240s`) via `next_retry_at` and resets `OutboxEvent.status = PENDING`.
   - Manual retries from the UI (**Notifications -> Retry**) reset the `OutboxEvent` and push a fresh `dispatch_outbox_event.delay(...)` job to **Redis DB 1**.

### D. Where Celery Beat (Cron Scheduler) Is Used (`backend/config/celery.py`)
**Celery Beat** (`celery -A config beat`) acts as the project's **cron scheduler** — it does not execute tasks itself; it pushes scheduled tasks onto **Redis DB 1** for the Celery Worker to run:

1. **Every 30 seconds — `sweep_pending_outbox_events`** (`apps/notifications/tasks.py`):
   - Safety net + retry engine: queries PostgreSQL for up to 50 `OutboxEvent` rows where `status='PENDING'` and `next_retry_at <= now()`.
   - Ensures no WhatsApp notification is ever permanently lost even if Redis was temporarily down when an order committed, and drives all exponential-backoff retries automatically.
2. **Daily at 01:00 UTC (`crontab(minute=0, hour=1)`) — `sync_subscription_statuses`** (`apps/subscriptions/tasks.py`):
   - Marks `cancel_at_period_end=True` subscriptions whose `current_period_end <= now()` as `CANCELLED`.
   - Marks expired `TRIALING` subscriptions whose `trial_ends_at <= now()` as `PAST_DUE`.

### E. End-to-End Flow Summary

```
Guest Places Order (POST /public/menu/<qr>/orders/)
   │
   ▼
Django (@transaction.atomic -> PostgreSQL)
   ├─ Save Order + Price Snapshots + AuditLog
   └─ Save OutboxEvent (PENDING) + NotificationLog (PENDING)
   │
   ▼ (Only after PostgreSQL COMMIT succeeds)
transaction.on_commit
   ├─► Redis DB 0 (Channels) ──► Daphne WebSocket ──► React Live Orders / KDS / Tracker
   └─► Redis DB 1 (Celery Broker) ──► Celery Worker ──► Meta WhatsApp Cloud API
                                            │
                                      (If failed/delayed)
                                            ▼
Celery Beat (Cron every 30s) ──► sweep_pending_outbox_events ──► Retries via Redis DB 1
Celery Beat (Cron 01:00 UTC) ──► sync_subscription_statuses  ──► Updates expired plans
```
