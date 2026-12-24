# Project handover

For a new developer or AI agent. Updated 2026-12-24. It holds what stays true; **status lives elsewhere** so this file does not go stale:
[PENDING.md](PENDING.md) (not built or not decided), [BRD/REQUIREMENT_REGISTER.md](BRD/REQUIREMENT_REGISTER.md), and the merged pull requests.

## What this is

Accounting software for Indian businesses, textile first, to be given to many clients. Keep core tables industry-neutral.
The owner is a developer, not an accountant: use plain words.

## How it fits together

```
Web app (Next.js)  →  Backend (NestJS)  →  Accounting service (erpnext-wrapper)  →  ERPNext + India Compliance
   :3000                 :3001                 :3002                                   :8080
                    PostgreSQL accounting_db   PostgreSQL (its own database)           MariaDB
```

- Only the accounting service talks to ERPNext. Never touch ERPNext's database, and never enter or fix records directly in ERPNext: data goes in through our app.
- ERPNext does the accounting only (ADR-017). Orders, receipts, delivery notes and all stock live in our app.
- Reports about the books are read from ERPNext.
- Writes to ERPNext go through an outbox (`sync_jobs`) and a background worker, so a record can be pending or failed.
- Every company has its own ERPNext site, except the first test company on `accounting.localhost`
  ([plan](DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md)). The browser sends the chosen company as `X-Company-Id`.
- The contract between backend and accounting service is written down and tested:
  [INTEGRATION/WRAPPER_CONTRACT.md](INTEGRATION/WRAPPER_CONTRACT.md).
- Data that is the same for every company, such as the HSN/SAC list, is shared (ADR-018).

## Folders

| Folder | What it is |
|---|---|
| `backend/` | Main API (`/api`, Swagger at `/api/docs`), Prisma schema and migrations |
| `erpnext-wrapper/` | Accounting service (`/api/v1`) |
| `frontend/` | Web app; calls the backend through `/proxy` |
| `erpnext/` | Docker setup and scripts for ERPNext |
| `infra/` | Local PostgreSQL (port 5434) |
| `docs/` | BRD, architecture, database, API, accounting notes, testing |

## Running it

Docker Desktop must be open. Copy each `.env.example` to `.env`; never commit `.env` files or keys.
Node version is in `.nvmrc`. `backend` and `erpnext-wrapper` use Yarn 4; `frontend` uses Yarn 1.

```bash
cd infra && docker compose -f docker-compose.dev.yml --env-file .env up -d
cd erpnext && docker compose -p accounting-erpnext -f compose.generated.yaml up -d   # first time: erpnext/README.md
cd erpnext-wrapper && yarn install && yarn prisma:deploy && yarn start:dev
cd backend && yarn install && yarn prisma:deploy && yarn start:dev
cd frontend && yarn install && yarn dev
```

First admin user: `yarn admin:create` in `backend`. New company site: [DEVELOPMENT/CREATING_A_COMPANY_SITE.md](DEVELOPMENT/CREATING_A_COMPANY_SITE.md).

## Checking your work

`yarn lint`, `yarn typecheck`, `yarn test` in each app; `yarn test:e2e` in `backend` and `erpnext-wrapper` (needs a throw-away
database in `TEST_DATABASE_URL`); `yarn build`. CI runs these for `backend` and `erpnext-wrapper` only, so **check the web app yourself**.

## Rules

- Branch from `main`, open a pull request into `main`; `develop` is not used. **Merge only when the owner says so.**
- Tax or accounting work: update [ACCOUNTING_INFO/](ACCOUNTING_INFO/) and its changelog in the same pull request. Anything uncertain goes
  into [ACCOUNTING_INFO/CA_QUESTIONS.md](ACCOUNTING_INFO/CA_QUESTIONS.md). See `CLAUDE.md`.
- New endpoints need their Swagger responses documented (a test fails otherwise).

## Read next

[BRD/MASTER_BRD.md](BRD/MASTER_BRD.md) (if it and this file disagree, the BRD wins: tell the owner),
[ARCHITECTURE/ARCHITECTURE_DECISIONS.md](ARCHITECTURE/ARCHITECTURE_DECISIONS.md), [DATABASE/DATABASE_DESIGN.md](DATABASE/DATABASE_DESIGN.md),
[CONTRIBUTING.md](../CONTRIBUTING.md).
