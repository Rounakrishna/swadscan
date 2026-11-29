# Deployment Guide

## 1. Docker Compose Stack (Recommended)

The root [docker-compose.yml](../docker-compose.yml) runs six coordinated services:
- `postgres` (`postgres:16-alpine`) — primary database with persistent volume
- `redis` (`redis:7-alpine`) — Django Channels layer, cache, and Celery broker/backend
- `backend` (`daphne -b 0.0.0.0 -p 8000 config.asgi:application`) — HTTP + WebSocket ASGI server
- `celery_worker` — asynchronous Meta WhatsApp Cloud API outbox dispatcher
- `celery_beat` — periodic 30s outbox retry sweeper and daily subscription status sync
- `frontend` — Vite production bundle served via Nginx

### Initial Boot
```bash
cd restaurant-saas
cp .env.example .env
# Edit .env with a strong DJANGO_SECRET_KEY, DB credentials, and optional Meta WhatsApp credentials
docker compose up -d --build
docker compose exec backend python manage.py migrate --noinput
docker compose exec backend python manage.py seed_demo
```

## 2. Production Hardening Checklist

1. Set `DJANGO_SETTINGS_MODULE=config.settings.prod` and `DJANGO_DEBUG=false`.
2. Generate a cryptographically random `DJANGO_SECRET_KEY` (at least 50 characters). Setting `prod.py` refuses to boot with any `dev-only-*` secret key.
3. Configure strict origins:
   - `DJANGO_ALLOWED_HOSTS=api.yourdomain.com`
   - `CORS_ALLOWED_ORIGINS=https://app.yourdomain.com`
   - `CSRF_TRUSTED_ORIGINS=https://app.yourdomain.com,https://api.yourdomain.com`
   - `PUBLIC_MENU_BASE_URL=https://app.yourdomain.com/m`
4. Terminate TLS at Nginx / Caddy / Load Balancer and forward WebSocket upgrades:
   ```nginx
   location /ws/ {
       proxy_pass http://backend:8000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```
5. Ensure `JWT_REFRESH_COOKIE_SECURE=true` (enforced automatically by `config.settings.prod`).
6. Follow [WHATSAPP_SETUP.md](WHATSAPP_SETUP.md) to enable Meta WhatsApp Cloud API order notifications.

## 3. Local Development Without Docker

### Backend
```bash
cd restaurant-saas/backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
python manage.py migrate
python manage.py seed_demo
daphne -b 0.0.0.0 -p 8000 config.asgi:application
# In separate terminals (with Redis running):
celery -A config worker -l info
celery -A config beat -l info
```

### Frontend
```bash
cd restaurant-saas/frontend
npm install
npm run dev
```

## 4. Running Automated Tests

```bash
# Backend (pytest + ruff)
cd restaurant-saas/backend
pytest
ruff check .

# Frontend (Vitest + TypeScript + Vite build)
cd restaurant-saas/frontend
npm run test
npm run build
```
