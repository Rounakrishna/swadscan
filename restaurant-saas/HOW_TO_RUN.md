# How to Run DinePulse (Complete Step-by-Step Guide)

This guide covers everything needed to run **DinePulse** locally on **Windows** or via **Docker Compose**, including initial setup, daily startup commands, demo credentials, tests, and Windows troubleshooting.

---

## Option A: Run Locally on Windows (Recommended for Development)

### 1. Prerequisites
Ensure these tools are installed on your Windows machine:
- **Python 3.12+** (backend virtual environment is at `restaurant-saas\backend\.venv`)
- **Node.js & npm** (use `npm.cmd` in PowerShell if `.ps1` scripts are restricted)
- **PostgreSQL** running on `localhost:5432`
- **Memurai** (Redis-compatible server for Windows) running on `localhost:6379`

---

### 2. First-Time Setup (Run Once)

#### Step 1: Configure `.env`
From `restaurant-saas\`:
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas
Copy-Item .env.example .env
```
Verify these key lines in `.env` (do **not** wrap `DJANGO_ALLOWED_HOSTS` in quotes):
```env
DJANGO_SETTINGS_MODULE=config.settings.dev
DJANGO_DEBUG=true
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000
CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000
DATABASE_URL=postgresql://restaurant_saas:restaurant_saas_dev_password@localhost:5432/restaurant_saas
REDIS_URL=redis://localhost:6379/0
CELERY_BROKER_URL=redis://localhost:6379/1
CELERY_RESULT_BACKEND=redis://localhost:6379/2
```

#### Step 2: Create PostgreSQL Database & User
Open `psql` as `postgres` (or use **pgAdmin 4**):
```powershell
& "C:\Program Files\PostgreSQL\19\bin\psql.exe" -U postgres -h localhost
```
Run:
```sql
CREATE USER restaurant_saas WITH PASSWORD 'restaurant_saas_dev_password';
CREATE DATABASE restaurant_saas OWNER restaurant_saas;
ALTER USER restaurant_saas CREATEDB;
\q
```

#### Step 3: Verify Memurai (Redis) is Running
```powershell
& "C:\Program Files\Memurai\memurai-cli.exe" ping
```
Expected output: `PONG`.

If it does not respond, start the Memurai service from **Services** (`services.msc` -> **Memurai** -> **Start** / **Automatic**) or run in an **Administrator PowerShell**:
```powershell
Set-Service -Name Memurai -StartupType Automatic
Start-Service -Name Memurai
```

#### Step 4: Install Dependencies (Only if `.venv` or `node_modules` are missing)
```powershell
# Backend
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\backend
python -m venv .venv
$env:AUTOBAHN_USE_NVX="0"
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt

# Frontend
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\frontend
npm.cmd install
```

#### Step 5: Run Migrations & Seed Demo Data
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\backend
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_demo
```

---

### 3. Daily Startup (Running the App)

Open separate PowerShell terminals:

#### Terminal 1 — Backend Server (HTTP + WebSockets via Daphne)
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\backend
.\.venv\Scripts\daphne.exe -b 0.0.0.0 -p 8000 config.asgi:application
```

#### Terminal 2 — Frontend Dev Server (React + Vite)
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\frontend
npm.cmd run dev
```

#### Terminal 3 *(Optional)* — Celery Worker (WhatsApp Outbox Dispatcher)
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\backend
.\.venv\Scripts\celery.exe -A config worker -l info --pool=solo
```

#### Terminal 4 *(Optional)* — Celery Beat (Periodic Outbox Retry Sweeper)
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\backend
.\.venv\Scripts\celery.exe -A config beat -l info
```

> [!TIP]
> To use Meta WhatsApp Cloud API in live mode instead of `SKIPPED` logs, configure `WHATSAPP_ENABLED=true`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_ACCESS_TOKEN` in `.env` as documented in [docs/WHATSAPP_SETUP.md](docs/WHATSAPP_SETUP.md).

---

## Option B: Run Everything with Docker Compose

1. Start **Docker Desktop** on Windows and wait until the Docker engine is ready.
2. Create `.env` from `.env.example` (inside `restaurant-saas\`).
3. Start all 6 containers (`postgres`, `redis`, `backend`, `celery_worker`, `celery_beat`, `frontend`):
   ```powershell
   cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas
   docker compose up --build -d
   ```
4. Apply migrations and seed demo data:
   ```powershell
   docker compose exec backend python manage.py migrate --noinput
   docker compose exec backend python manage.py seed_demo
   ```
5. Stop containers anytime with:
   ```powershell
   docker compose down
   ```

---

## 4. Application URLs & Seeded Demo Logins

Always open the frontend on **`localhost`** (not `127.0.0.1`) so `HttpOnly` refresh cookies match `localhost:8000`:

- **Landing Page**: `http://localhost:5173`
- **Staff / Admin Login**: `http://localhost:5173/login`
- **Super Admin Console**: `http://localhost:5173/admin-console`
- **Guest QR Menu — Saffron & Ember (Table T-01)**: `http://localhost:5173/m/saffron-table-01-demo`
- **Guest QR Menu — Bistro Verde (Table V-01)**: `http://localhost:5173/m/bistro-table-01-demo`
- **Backend Health Check**: `http://localhost:8000/api/v1/health/`
- **Swagger OpenAPI Docs**: `http://localhost:8000/api/docs/`
- **ReDoc OpenAPI Docs**: `http://localhost:8000/api/redoc/`

### Seeded Accounts (`python manage.py seed_demo`)

| Role | Email | Password |
| :--- | :--- | :--- |
| **SaaS Super Admin** | `admin@dinepulse.io` | `AdminPass123!` |
| **Saffron & Ember — Owner** | `owner@saffron.demo` | `DemoPass123!` |
| **Saffron & Ember — Manager** | `manager@saffron.demo` | `DemoPass123!` |
| **Saffron & Ember — Kitchen (KDS)** | `kitchen@saffron.demo` | `DemoPass123!` |
| **Saffron & Ember — Waiter** | `waiter@saffron.demo` | `DemoPass123!` |
| **Bistro Verde — Owner** | `owner@bistro.demo` | `DemoPass123!` |

---

## 5. Running Automated Tests & Quality Checks

### Backend
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\backend
.\.venv\Scripts\python.exe manage.py check --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py spectacular --settings=config.settings.test --validate --fail-on-warn
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\ruff.exe check .
```

### Frontend
```powershell
cd D:\coding\QR_MENU_PRODUCT\restaurant-anti-phase1\restaurant-saas\frontend
npm.cmd run test
npm.cmd run build
```

---

## 6. Windows Troubleshooting Quick Reference

- **`ModuleNotFoundError: No module named 'celery'`**: Always run `.\.venv\Scripts\python.exe` inside `restaurant-saas\backend` instead of global `python`.
- **`npm.ps1 cannot be loaded` in PowerShell**: Use `npm.cmd` instead of `npm` (or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`).
- **`ENOENT: no such file or directory ... package.json`**: Make sure you `cd` into `restaurant-saas\frontend` before running `npm.cmd run dev`.
- **`FATAL: password authentication failed for user "restaurant_saas"`**: Ensure PostgreSQL is running and the `restaurant_saas` user/database exist (or update `DATABASE_URL` in `.env`).
- **WebSockets disconnect / `Error 10061` on port `6379`**: Ensure the **Memurai** (or Redis) service is started and responds `PONG` to `memurai-cli.exe ping`.
