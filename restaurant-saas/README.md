# DinePulse — Multi-Tenant Restaurant QR Ordering SaaS

Production-grade multi-tenant Restaurant QR Ordering SaaS built with a modular monolith architecture (`Django 5.2 + DRF + Channels + Celery + PostgreSQL + Redis`) and a `React + TypeScript + Vite` frontend.

## Interfaces
1. **Customer QR Menu** (`/m/:qrToken`) — Zero-signup QR table menu, dietary filters, required/multi-select dish customization, persistent cart, idempotent checkout with server-side Decimal price snapshots, and live WebSocket order tracker.
2. **Restaurant Owner / Staff Dashboard** (`/dashboard/*`) — Overview & analytics, real-time WebSocket Live Order Board, Kitchen Display System (KDS) with elapsed timers & chime, Menu & Addons CRUD, Tables & SVG QR generator/rotator/print tent cards, Staff RBAC (`OWNER`, `MANAGER`, `KITCHEN`, `WAITER`), WhatsApp notification logs & retries, Subscription quotas/plan switching, and immutable Audit Logs.
3. **SaaS Super Admin Console** (`/admin-console`) — Platform MRR/GMV KPIs, tenant onboarding & suspension, subscription plan management, platform notification oversight, and cross-tenant audit logs.

## Quick Start (Docker Compose)
```bash
cd restaurant-saas
cp .env.example .env
docker compose up --build -d
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py seed_demo
```

- Frontend: `http://localhost:5173`
- Backend API & Swagger Docs: `http://localhost:8000/api/docs/`
- ReDoc: `http://localhost:8000/api/redoc/`

## Seeded Demo Credentials (`python manage.py seed_demo`)
- **Super Admin**: `admin@dinepulse.io` / `AdminPass123!`
- **Saffron & Ember (Owner)**: `owner@saffron.demo` / `DemoPass123!`
- **Saffron & Ember (Kitchen)**: `kitchen@saffron.demo` / `DemoPass123!`
- **Saffron & Ember (Waiter)**: `waiter@saffron.demo` / `DemoPass123!`
- **Bistro Verde (Owner)**: `owner@bistro.demo` / `DemoPass123!`
- **Sample Table QR URL**: `http://localhost:5173/m/saffron-table-01-demo`

## Documentation
- [Step-by-Step Local & Docker Run Guide](HOW_TO_RUN.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Meta WhatsApp Cloud API Setup](docs/WHATSAPP_SETUP.md)
