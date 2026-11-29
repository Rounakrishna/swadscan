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
