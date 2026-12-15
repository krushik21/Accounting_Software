# Development Setup (PLANNED – nothing installed yet)

**Status:** DRAFT. Per the owner, no repositories are created and nothing is installed until the BRD and architecture are approved.

## 1. Applications and ports (PROPOSED)

| App | Folder | Port | Notes |
|---|---|---|---|
| Next.js frontend | frontend/ | 3000 | |
| Main Backend (NestJS) | backend/ | 3001 | |
| ERPNext Wrapper (NestJS) | erpnext-wrapper/ | 3002 (ADR-014) | new under ADR-001 |
| PostgreSQL (main + wrapper DBs) | infra/ | 5434 (configurable, `POSTGRES_HOST_PORT`) | |
| Wrapper DB | – | same server, separate DB/schema (ADR-011) | |
| ERPNext | erpnext/ (frappe_docker) | 8080 | existing setup; custom image with India Compliance (ADR-005) |
| MariaDB | inside frappe_docker | existing config | |

## 2. Environment files (examples only, no real secrets)

frontend/.env.local
```
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```
backend/.env (no ERPNext settings any more, changed by ADR-001)
```
PORT=3001
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5434/accounting_db
ACCOUNTING_ENGINE_URL=http://localhost:3002/api/v1
ACCOUNTING_ENGINE_SERVICE_CREDENTIAL=...   # mechanism per ADR-012
```
erpnext-wrapper/.env
```
PORT=3002
WRAPPER_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5434/erp_wrapper_db   # if ADR-011 option B
ERPNEXT_DEFAULT_BASE_URL=http://localhost:8080
ERPNEXT_API_KEY=...        # per site; moves to secret store / tenant registry later
ERPNEXT_API_SECRET=...
ALLOWED_SERVICE_IDS=main-backend
```
Never commit .env files.

## 3. Setup order (from the owner's guide, updated for ADR-001)
1. Inspect existing environment (Docker, frappe_docker, sites frontend / business-a.local / business-b.local, volumes, ports).
2. ERPNext: build custom image with India Compliance; install on sites only with owner approval and backups.
3. Wrapper: initialise NestJS, health endpoint, ERPNext client, one read call.
4. Main Backend: initialise NestJS, PostgreSQL, health endpoint, AccountingEngineClient calling Wrapper health.
5. Frontend: initialise Next.js, API client, call Main Backend health.
6. End-to-end check: Next.js → Main Backend → Wrapper → ERPNext round trip with correlation id visible in all logs.

## API documentation rule (all modules, owner 2026-12-15)

When you add or change an endpoint, document its success response and the errors it can really return with the helpers in `src/common/api-responses.ts` (see docs/API/API_DOCUMENTATION.md §0, REQ-API-003). `yarn test:e2e` fails if you forget.
