# LaundryFlow

LaundryFlow is a multi-tenant laundry POS and operations platform powered by **Odoo 20 Enterprise**, consisting of a **Flutter Android/mobile POS app**, a **standalone OWL 2 staff web application** (`/laundry`), and a **custom Odoo 20 addon** (`laundryflow_backend`).

---

## Repository Structure

```text
LaundryFlow/
├── backend/    # Custom Odoo 20 Enterprise addon (laundryflow_backend)
├── mobile/     # Flutter mobile POS application
├── docs/       # Local setup & architecture documentation
├── postman/    # Postman API testing collections
├── DESIGN.md   # Visual design system specification
└── README.md
```

---

## Components & Implemented Features

### 1. Mobile App (`mobile/` — Flutter)
- **Odoo-Style Two-Step Multi-Tenant Auth:**
  - Dedicated **Workspace Selection** (`GET /api/laundry/auth/tenants`, single/last-used preselection, `list_db=False` manual DB entry fallback).
  - Dedicated **Login** (`POST /api/laundry/auth/login` scoped to selected `db`, strict internal-staff gating rejecting portal/non-internal accounts, and workspace switching).
  - Secure session credential storage via `flutter_secure_storage` (with legacy plaintext migration), startup verification (`GET /api/laundry/auth/me`), and `X-Tenant-Db` / `X-Odoo-Database` + Bearer `session_id` headers on API requests.
- **POS & Operations:** Dashboard, queue & order status workflow, order creation (`kg`, `pcs`, `set`, `m²`), customer management, delivery/pickup handling, invoice & cashier payment recording, WhatsApp notification preview/sending, adaptive Light/Dark/System themes, and responsive layouts across compact and wide mobile form factors.

### 2. Web App (`backend/static/src/laundry_web/` — OWL 2 at `/laundry`)
- **Authentication & App Shell:** Tenant selector, staff login/logout, session restoration (`/api/laundry/auth/me`), HttpOnly cookie + CSRF protection, and responsive sidebar/header navigation.
- **Active Modules:**
  - **Dashboard:** Daily KPIs, order status overview, and recent orders.
  - **Cashier / POS:** Multi-service cart, `regular` / `same_day` speeds, pickup/delivery, inline quick customer creation, and immediate payment handling.
  - **Orders & Order Detail:** Search, status/payment filters, workflow transitions, delivery updates, cumulative payment recording, and WhatsApp preview/send.
  - **Customers & Services:** Customer search/create/archive (`409` duplicate recovery) and service catalog management.
  - **Inventory, Reports & Settings:** Stock/batch expiration monitoring (`/api/laundry/inventory`), order analytics & CSV export (`limit <= 100`), and read-only session/service-speed configuration.
- **Odoo Backend Managed Only:** Scheduled promotions (`laundry.promotion`), automated owner income reports (`laundry.income.report`), and system settings writes (`res.config.settings`) remain managed inside Odoo Backend (`/web`) until dedicated REST endpoints are exposed.

### 3. Odoo 20 Backend Addon (`backend/` — `laundryflow_backend`)
- **Dependencies (`backend/__manifest__.py`):** `base`, `web`, `contacts`, `account`, `stock`, `product_expiry`, `infinys_whatsapp_gateway`.
- **Capabilities:** Multi-tenant (`1 store = 1 DB`) routing, orders & dynamic status pipelines, invoicing/payments, inventory & lot expiration tracking, scheduled WhatsApp promotions, owner income reports, and OpenAPI/Scalar docs (`/api/docs`).

---

## Verification & Local Setup

- **Flutter Mobile (`mobile/`):**
  ```powershell
  cd mobile
  flutter analyze --no-pub
  flutter test --no-pub
  ```
- **Web Frontend Unit Tests (`backend/tests/test_web_formatters.mjs`):**
  ```powershell
  node --test backend/tests/test_web_formatters.mjs
  ```
- **Local Odoo 20 Enterprise Setup:** See [docs/LOCAL_ODOO20_SETUP.md](docs/LOCAL_ODOO20_SETUP.md) for prerequisite dependencies (`Odoo 20 Enterprise`, `infinys_whatsapp_gateway`), the `./backend` → `laundryflow_backend` mount requirement, and isolated local Docker Compose instructions.
