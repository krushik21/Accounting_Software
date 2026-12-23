# erpnext – ERPNext v16 + India Compliance

Configuration to build and run the accounting engine with the official [frappe_docker](https://github.com/frappe/frappe_docker) project. Only **our** config lives here; frappe_docker is cloned into `erpnext/.frappe_docker/` (git-ignored) by the scripts.

Related: ADR-005 (India Compliance), REQ-INF-001, REQ-INF-002, `docs/DEVELOPMENT/PROJECT_SETUP_PLAN.md` (SETUP-003/004).

## What's here

| File | Purpose |
|---|---|
| `apps.json` | Apps baked into the image: `erpnext` (version-16) and `india_compliance` (version-16). Frappe itself is version-16. |
| `.env.example` | Build and run settings. Copy to `.env` (never committed). |
| `compose.override.yml` | Our small additions on top of frappe_docker's compose files. |
| `scripts/inspect-existing.sh` | **Read-only** inventory of existing containers, volumes and ports. |
| `scripts/build-image.sh` | Builds `accounting-erpnext:16` using frappe_docker's `images/layered/Containerfile`. |
| `scripts/compose-config.sh` | Generates `compose.generated.yaml` (frappe_docker compose + MariaDB + Redis + no-proxy + our override). |
| `scripts/create-site.sh` | Creates the site and installs ERPNext + India Compliance. |
| `scripts/create-wrapper-user.sh` | Creates or updates the Wrapper's ERPNext user with its roles. Safe to re-run. |
| `scripts/backup-site.sh` | Backs up the site (database + files). |

## Services (from frappe_docker)
frontend (nginx, port 8080) · backend (Frappe/ERPNext) · websocket · db (MariaDB) · redis-cache · redis-queue · queue-short · queue-long · scheduler. Do not remove any of them.

## Fresh install (SETUP-004)
Prerequisites: Docker Desktop with BuildKit, Docker Compose v2, git.

```bash
cd erpnext
cp .env.example .env              # set DB_PASSWORD and ADMIN_PASSWORD

# 1. Inspect what exists today (deletes nothing)
./scripts/inspect-existing.sh

# 2. Owner confirms the list, THEN the old setup is removed (commands chosen from the inventory, run only after confirmation)

# 3. Build and start
./scripts/build-image.sh          # takes a while: clones and builds frappe, erpnext, india_compliance
./scripts/compose-config.sh
docker compose -p accounting-erpnext -f compose.generated.yaml up -d

# 4. Create the site
./scripts/create-site.sh   # prints the API key and secret at the end
```
Open http://accounting.localhost:8080 (or http://localhost:8080) and log in as Administrator.

## API user for the ERPNext Wrapper
`create-site.sh` makes this user and its key. To repeat it for a site, run `./scripts/site-key.sh <site-name>` (a new secret replaces the old one). It creates `WRAPPER_USER` (default `erpnext-wrapper@accounting.local`) with these roles, or adds any that are missing:

| Role | Why |
|---|---|
| System Manager | System Settings, site-level masters, reading the setup status |
| Accounts Manager | ERPNext's one-time setup (Accounts Settings, chart of accounts, GST templates); later invoices and payments |
| Stock Manager | Setup (Stock Settings, warehouses); later stock documents |
| Sales Manager, Purchase Manager | Setup (Selling/Buying settings, price lists); later sales and purchase flows |
| Sales Master Manager, Purchase Master Manager | Customer Group, Territory, Supplier Group, Customer, and Supplier masters |
| Item Manager | Setup (item groups, UOMs); later items |

Do **not** run ERPNext's setup wizard by hand: the Wrapper runs it once, with the company's details, when the company is set up. For the default site the printed key and secret go only into `erpnext-wrapper/.env`; for a company's own site they are pasted on the app's "Connect to ERPNext" screen (`docs/DEVELOPMENT/CREATING_A_COMPANY_SITE.md`).

To add another company's site: `./scripts/create-site.sh acme.localhost`.

## Site helper (the "Create ERPNext Site" button)
`erpnext/helper/` is a small program that runs on the ERPNext server and lets the app create a company's site: only this machine may create sites, so the web app never runs commands here. It can create a site and make a key for a site **it created, for the company it created it for**. It cannot delete, and takes no commands from the caller.

```bash
./scripts/setup-site-helper.sh   # once: a shared token in erpnext/.env and erpnext-wrapper/.env
node helper/server.mjs           # keep it running; then restart the accounting service
node --test helper/*.test.mjs    # its tests
```

| Setting (`erpnext/.env` or environment) | Default | |
|---|---|---|
| `SITE_HELPER_TOKEN` | none (required, 32+ characters) | the accounting service sends the same value |
| `SITE_HELPER_HOST`, `SITE_HELPER_PORT` | `127.0.0.1`, `3003` | keep it off the public network |
| `SITE_HELPER_SITE_URL` | `http://{site}:8080` | the address a new site is reached on |
| `SITE_HELPER_SUFFIX` | `.localhost` | site names must end with this; set your domain in production |

It remembers which sites it made in `helper/.sites.json` (no keys in it): back it up with the server. In production the accounting service must reach it over a private network or TLS.

## Notes
- `FRAPPE_DOCKER_REF` is pinned to frappe_docker commit `630d412` (verified in SETUP-004: frappe 16.65.0, ERPNext 16.63.0, India Compliance 16.12.0). Change it only through a PR, after testing.
- MariaDB is never accessed by our applications (REQ-ARC-003).
