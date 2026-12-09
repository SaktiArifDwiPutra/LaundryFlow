# LaundryFlow Web — Local Odoo 20 Enterprise Setup Plan

Status: **SETUP PLAN ONLY — BLOCKED BY MISSING PREREQUISITES**

This document captures the isolated local runtime architecture and prerequisite checklist discovered during **Phase 5.1** for running `laundryflow_backend` (`/laundry`) locally without touching production.

---

## 1. Machine & Repository Baseline (Observed)

- **OS:** Windows 11 Home Single Language (`10.0.26200`)
- **Node.js / npm:** `v24.21.0` / `11.14.1`
- **Python:** `3.10.6` (`C:\laragon\bin\python\python-3.10\python.exe`) and empty venv at `C:\Odoo\venv` (`pip 22.2.1`, `setuptools 63.2.0` only)
- **Docker / Compose:** `Docker 29.8.2`, `Docker Compose v5.5.1` installed; `com.docker.service` currently **Stopped**
- **WSL:** WSL 2 installed (`Ubuntu-24.04` Stopped, `docker-desktop` Stopped)
- **PostgreSQL:** Not installed locally
- **Odoo Source / Enterprise:** Not installed locally

---

## 2. Mandatory Prerequisites Before Local Startup

From `backend/__manifest__.py` and `backend/__init__.py`:

1. **Official Odoo 20 Enterprise Runtime / Addons**
   - Required because the target production environment is **Odoo 20 Enterprise** and `backend/__init__.py` depends on Odoo 20 APIs (`odoo.orm.fields_binary.BinaryBytes`, `ir.config_parameter.get_str`/`set_str`, `odoo.http.router`, `odoo.http.session.SESSION_ROTATION_EXCLUDED_PATHS`).
   - Standard Docker Hub `odoo` images contain **Odoo Community only** and must not be substituted silently as full Enterprise parity.
   - Obtain the official Odoo 20 Enterprise addons directory or company-approved private Docker image through authorized company/partner Odoo channels.

2. **Custom Gateway Dependency: `infinys_whatsapp_gateway`**
   - Declared in `backend/__manifest__.py` `depends`:
     `base`, `web`, `contacts`, `account`, `stock`, `product_expiry`, `infinys_whatsapp_gateway`.
   - Provides model `infinys.wapi.outbox` used by `laundry.order`, `laundry.promotion`, and `laundry.income.report`.
   - Currently absent from this repository and machine; copy/mount it alongside Enterprise addons before installing `laundryflow_backend`.

3. **Running Docker Desktop & PostgreSQL (via Isolated Compose)**
   - Start Docker Desktop (`com.docker.service`) and keep WSL 2 enabled, or install local PostgreSQL 15/16.

---

## 3. Critical Addon Mount Naming Requirement

Inside this repository, the addon source lives at `backend/`. However, its Odoo technical name (used by `laundryflow_backend.laundry_web_assets`, `laundryflow_backend.laundry_web_app_page`, and asset URLs `/laundryflow_backend/static/...`) is **`laundryflow_backend`**.

When configuring `addons_path`, mount `backend/` **specifically as `laundryflow_backend`**:

- **Correct:** `./backend:/mnt/extra-addons/laundryflow_backend:ro`
- **Incorrect:** `./backend:/mnt/extra-addons/backend:ro` (Odoo would register the module as `backend` instead of `laundryflow_backend`, breaking QWeb view IDs and OWL asset bundles).

Also keep `server_wide_modules` compatible (`base,web,laundryflow_backend`) as patched in `backend/__init__.py`.

---

## 4. Proposed Isolated Local Architecture

When prerequisites (1)–(3) are provided in **Phase 5.2**, use a local-only Docker Compose project (never pointing to production VPS or production DBs):

- **`db` container:** `postgres:16-alpine` bound only to `127.0.0.1` (or internal Compose network), persisting to a named Docker volume (`laundryflow_local_pgdata`).
- **`odoo` container:** Authorized Odoo 20 Enterprise image (or official Odoo 20 base + mounted `enterprise-addons` + `vendor-addons/infinys_whatsapp_gateway`), bound strictly to `127.0.0.1:8069:8069`.
- **Disposable local database:** e.g. `laundry_local_dev` (never real customer/company data).
- **Local URL:** `http://localhost:8069/laundry` (or `http://localhost:8069/laundry/login?db=laundry_local_dev` in multi-DB setups).

### Example `.env` Placeholders (Never Commit Real Values)

Ensure `.env`, `docker/enterprise-addons/`, and `docker/vendor-addons/` are added to `.gitignore` before creating local files:

```dotenv
COMPOSE_PROJECT_NAME=laundryflow_local
ODOO_PORT=8069
POSTGRES_DB=postgres
POSTGRES_USER=odoo
POSTGRES_PASSWORD=CHANGE_ME_LOCAL_ONLY
ODOO_ADMIN_PASSWORD=CHANGE_ME_LOCAL_ADMIN
ODOO_LOCAL_DB=laundry_local_dev
```

### Example `docker-compose.local.yml` (For Phase 5.2)

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: ${POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - laundryflow_local_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}"]
      interval: 5s
      timeout: 5s
      retries: 10

  odoo:
    image: <COMPANY_APPROVED_ODOO_20_ENTERPRISE_IMAGE>
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "127.0.0.1:${ODOO_PORT}:8069"
    environment:
      HOST: db
      USER: ${POSTGRES_USER}
      PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - laundryflow_local_filestore:/var/lib/odoo
      - ./docker/odoo.conf:/etc/odoo/odoo.conf:ro
      - ./docker/enterprise-addons:/mnt/enterprise-addons:ro
      - ./docker/vendor-addons:/mnt/vendor-addons:ro
      - ./backend:/mnt/extra-addons/laundryflow_backend:ro

volumes:
  laundryflow_local_pgdata:
  laundryflow_local_filestore:
```

### Example `docker/odoo.conf`

```ini
[options]
addons_path = /usr/lib/python3/dist-packages/odoo/addons,/mnt/enterprise-addons,/mnt/vendor-addons,/mnt/extra-addons
data_dir = /var/lib/odoo
db_host = db
db_port = 5432
db_user = odoo
db_password = CHANGE_ME_LOCAL_ONLY
admin_passwd = CHANGE_ME_LOCAL_ADMIN
server_wide_modules = base,web,laundryflow_backend
list_db = True
proxy_mode = False
log_level = info
```

---

## 5. Safe Operational Commands (Once Ready)

- **Start stack:** `docker compose -f docker-compose.local.yml up -d`
- **Initialize fresh local DB & install `laundryflow_backend`:**
  `docker compose -f docker-compose.local.yml exec odoo odoo -d laundry_local_dev -i laundryflow_backend --without-demo=all --stop-after-init`
- **Upgrade addon after frontend/view changes:**
  `docker compose -f docker-compose.local.yml exec odoo odoo -d laundry_local_dev -u laundryflow_backend --stop-after-init`
- **Inspect Odoo logs:** `docker compose -f docker-compose.local.yml logs -f odoo`
- **Stop safely (preserving local database & filestore volumes):**
  `docker compose -f docker-compose.local.yml stop` or `docker compose -f docker-compose.local.yml down`

> **WARNING:** Never run `docker compose down -v` or `docker volume prune` unless you intentionally want to destroy local PostgreSQL databases (`laundryflow_local_pgdata`) and uploaded attachments (`laundryflow_local_filestore`).

---

## 6. Known Limitations

- Cannot boot or verify Odoo 20 Enterprise locally until official Enterprise addons/image and `infinys_whatsapp_gateway` are supplied.
- Local setup is single-host development only (`proxy_mode = False`, `http://localhost:8069`) and intentionally avoids production HTTPS domains, WAPI credentials, or real tenant dumps.

