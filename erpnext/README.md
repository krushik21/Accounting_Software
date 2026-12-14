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
./scripts/create-site.sh
```
Open http://accounting.localhost:8080 (or http://localhost:8080) and log in as Administrator.

## API user for the ERPNext Wrapper
After the site exists: create a user (e.g. `wrapper-integration@…`), give it only the roles it needs, then *User → Settings → API Access → Generate Keys*. The key and secret go only into `erpnext-wrapper/.env`, never into the Main Backend or frontend.

## Notes
- `FRAPPE_DOCKER_REF` is pinned to frappe_docker commit `630d412` (verified in SETUP-004: frappe 16.65.0, ERPNext 16.63.0, India Compliance 16.12.0). Change it only through a PR, after testing.
- MariaDB is never accessed by our applications (REQ-ARC-003).
