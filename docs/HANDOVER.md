# Project Handover: Accounting Software (ERPNext)

**Purpose of this file:** let a new AI coding agent (or developer) understand this project and continue it without losing context.
**Written:** 2026-12-15. **Repo:** https://github.com/krushik21/Accounting_Software
**Working branch from now on:** `develop` (created from `main` at commit `fe4ed7a`). Do your work on branches cut from `develop` and open pull requests into `develop`. Do not push to `main`.

> Read this file first, then the BRD. If this file and the BRD disagree, **the BRD wins**, and you should tell the owner.

---

## 1. Read these first (in this order)

| # | Document | Why |
|---|---|---|
| 1 | [docs/BRD/MASTER_BRD.md](BRD/MASTER_BRD.md) | **Single source of truth** for what we build |
| 2 | [docs/BRD/REQUIREMENT_REGISTER.md](BRD/REQUIREMENT_REGISTER.md) | Every requirement ID with BRD / development / test status |
| 3 | [docs/BRD/OPEN_QUESTIONS.md](BRD/OPEN_QUESTIONS.md) | Questions still waiting for the owner |
| 4 | [docs/BRD/CHANGELOG.md](BRD/CHANGELOG.md) | History of decisions (superseded ones are kept, never deleted) |
| 5 | Module BRDs in [docs/BRD/MODULES/](BRD/MODULES/) | Detail per module (see list below) |
| 6 | [docs/ARCHITECTURE/ARCHITECTURE.md](ARCHITECTURE/ARCHITECTURE.md) and [ARCHITECTURE_DECISIONS.md](ARCHITECTURE/ARCHITECTURE_DECISIONS.md) | Architecture and ADRs |
| 7 | [docs/DATABASE/DATABASE_DESIGN.md](DATABASE/DATABASE_DESIGN.md) | Table design for our PostgreSQL |
| 8 | [docs/INTEGRATION/ERPNext_INTEGRATION.md](INTEGRATION/ERPNext_INTEGRATION.md) | How the Wrapper talks to ERPNext |
| 9 | [docs/API/API_DOCUMENTATION.md](API/API_DOCUMENTATION.md) | API conventions, Swagger rule |
| 10 | [CONTRIBUTING.md](../CONTRIBUTING.md) | Branches, commits, PRs, "never do" list |
| 11 | [docs/TESTING/TEST_CASES.md](TESTING/TEST_CASES.md) | Test records (iMac runs) |

Module BRDs:
[AUTHENTICATION](BRD/MODULES/AUTHENTICATION.md) ·
[COMPANY_MANAGEMENT](BRD/MODULES/COMPANY_MANAGEMENT.md) ·
[DEFAULT_MASTERS](BRD/MODULES/DEFAULT_MASTERS.md) ·
[ITEM_MANAGEMENT](BRD/MODULES/ITEM_MANAGEMENT.md) ·
[CUSTOMER_MANAGEMENT](BRD/MODULES/CUSTOMER_MANAGEMENT.md) ·
[SUPPLIER_MANAGEMENT](BRD/MODULES/SUPPLIER_MANAGEMENT.md) ·
[PURCHASE_MANAGEMENT](BRD/MODULES/PURCHASE_MANAGEMENT.md) ·
[SALES_MANAGEMENT](BRD/MODULES/SALES_MANAGEMENT.md) ·
[INVENTORY_MANAGEMENT](BRD/MODULES/INVENTORY_MANAGEMENT.md) ·
[ACCOUNTING](BRD/MODULES/ACCOUNTING.md) ·
[REPORTS](BRD/MODULES/REPORTS.md) ·
[_MODULE_TEMPLATE](BRD/MODULES/_MODULE_TEMPLATE.md) (use it for new modules)

---

## 2. Purpose and scope

- We are building **accounting software for Indian businesses**, **textile businesses first**. Other industries are added later, so the design must stay **industry-neutral** (no textile-only hard-coding in core tables).
- **First release:** **one** textile trading company that buys and sells a mix of fabric, yarn and ready-made garments. **No** production or job-work tracking.
- **Build order (owner):** company setup → default masters → items → customers → suppliers → purchase flow (PO → Purchase Receipt → Purchase Invoice → Payment) → sales flow (SO → Delivery Note → Sales Invoice → Payment) → records / reports + GST.
- **Backend first.** The Next.js frontend is deferred until all backend modules are tested. APIs are tested through **Swagger UI** (this replaced Postman for our own APIs).
- **Users in release 1:** admins only (a role field exists for later).

---

## 3. Stack and architecture

```
Next.js frontend  →  Main Backend (NestJS)  →  ERPNext Wrapper (NestJS)  →  ERPNext v16 + India Compliance
   :3000 (later)          :3001                       :3002                         :8080
                     PostgreSQL accounting_db    PostgreSQL erp_wrapper_db          MariaDB (ERPNext only)
```

| Part | Tech |
|---|---|
| Runtime | Node 24 LTS (`.nvmrc`), TypeScript ~6.0 (**not 7**, it breaks the TS tooling) |
| Package manager | Yarn 4 via corepack, `nodeLinker: node-modules`, one `yarn.lock` per app |
| Backend + Wrapper | NestJS 12 (**ESM-only**: `"type":"module"`, relative imports end in `.js`), Prisma 7, Vitest + unplugin-swc (not Jest) |
| Databases | PostgreSQL 18 (Docker, `infra/`), two separate DBs and users |
| Accounting engine | ERPNext v16 + India Compliance (GST), custom frappe_docker image, Docker |

### Key decisions (ADRs, all owner-approved; full text in ARCHITECTURE_DECISIONS.md)

| ADR | Decision |
|---|---|
| **ADR-001** | Separate NestJS **ERPNext Wrapper**. It is the **only** component that talks to ERPNext. The Main Backend and frontend **never** call ERPNext. Never access ERPNext's MariaDB directly. |
| ADR-005 | GST via **India Compliance** app (custom image). |
| ADR-006 | Prisma 7. |
| **ADR-007** | Master-data sync to ERPNext = **transactional outbox + background worker** in the Main Backend (`sync_jobs` table, statuses on each record, retries with backoff, admin retry endpoint). |
| ADR-008 | Monorepo. |
| ADR-009 | Admin auth in the Main Backend: 15-min access token, 7-day refresh token. |
| **ADR-011** | Wrapper has its **own small DB** (tenant registry, idempotency, operation status). **No master data** in it. |
| ADR-012 | Main Backend → Wrapper calls use **Ed25519-signed JWTs** (≤5 min; iss/aud/tid/uid/jti). |
| **ADR-017** | **ERPNext is the accounting engine only.** PO, purchase receipt, SO, delivery note, goods side of returns, and **all stock / warehouses live only in our app + PostgreSQL**. Purchase/sales invoices, credit/debit notes and payments are saved in our DB **and** posted to ERPNext (non-stock items, `update_stock` off, perpetual inventory off). |
| **ADR-018** | Reference data that is the same for every company (e.g. HSN/SAC catalog, HSN GST rates) lives in **shared global tables** (no `company_id`). Company data stays company-scoped. |

Pending ADRs: 002 (stock source, largely settled by ADR-017), 003 (GST preview), 004 (tenant mapping), 010 (edit/cancel posted docs), 013 (API contract sharing), 014 (Wrapper port, using 3002), 015 (who provisions a business), **016 (sync mode for invoices/payments: decide when purchase/sales starts)**.

---

## 4. Repo layout

| Folder | What it is |
|---|---|
| `backend/` | Main Backend (NestJS). Modules in `src/`: `auth`, `admin-users`, `companies`, `masters`, `items`, `sync` (outbox worker), `accounting-engine` (client for the Wrapper), `audit`, `cli` (first-admin command), `common` (incl. `api-responses.ts`), `health`, `prisma`, `config`. Prisma schema/migrations in `prisma/`. |
| `erpnext-wrapper/` | ERPNext Wrapper (NestJS). `src/`: `erpnext` (HTTP client), `companies`, `masters`, `items`, `tenants`, `auth` (service JWT verify), `common`, `health`, `prisma`. |
| `erpnext/` | Our config for frappe_docker (`apps.json`, `compose.override.yml`, `scripts/` for build, compose, site creation, Wrapper user, backup). |
| `infra/` | Local PostgreSQL in Docker (`docker-compose.dev.yml`). |
| `frontend/` | Placeholder for Next.js (deferred). |
| `docs/` | BRD, architecture, DB, API, integration, development, testing, Postman collection, this file. |
| `.github/` | CI workflow, issue templates (requirement, task, bug, change request), PR template, CODEOWNERS, labels, dependabot. |

---

## 5. Running locally on the owner's iMac

- Machine: owner's iMac (macOS 15, Intel). Repo clone: `/Users/pc/Projects/Accounting_Software`.
- Only work inside this repo. **Do not touch other folders** in `/Users/pc/Projects` or other repos.
- Node 24 via nvm (Node 22 stays the system default for the owner's other projects; `.nvmrc` switches it). Yarn 4 via corepack. Docker Desktop must be open.

| Service | Where |
|---|---|
| ERPNext v16.63 + India Compliance 16.12 (Docker, compose project `accounting-erpnext`) | http://localhost:8080 , site `accounting.localhost` |
| PostgreSQL (Docker, `infra/`) | `127.0.0.1:5434` (5432 and 5433 are taken on the iMac) |
| Main Backend | http://localhost:3001/api , **Swagger: http://localhost:3001/api/docs** |
| ERPNext Wrapper | http://localhost:3002/api/v1 , Swagger: http://localhost:3002/api/v1/docs |

Start order:
```bash
# 1. ERPNext (already built; see erpnext/README.md for a fresh install)
cd erpnext && docker compose -p accounting-erpnext -f compose.generated.yaml up -d
# 2. PostgreSQL
cd ../infra && docker compose -f docker-compose.dev.yml --env-file .env up -d
# 3. Wrapper
cd ../erpnext-wrapper && yarn install && yarn prisma:deploy && yarn start:dev
# 4. Main Backend
cd ../backend && yarn install && yarn prisma:deploy && yarn start:dev
```

- Env files: copy each `.env.example` to `.env` (`backend/`, `erpnext-wrapper/`, `infra/`, `erpnext/`). Real values already exist on the iMac and are **git-ignored. Never commit `.env` or secrets.**
- Service keys: `cd erpnext-wrapper && yarn keys:generate` (private key → backend `SERVICE_PRIVATE_KEY`, public key → wrapper `SERVICE_AUTH_PUBLIC_KEY_MAIN_BACKEND`).
- ERPNext API user `erpnext-wrapper@accounting.local` (created by `erpnext/scripts/create-wrapper-user.sh`, roles: System Manager, Accounts/Stock/Sales/Purchase/Item Manager). Its key/secret go **only** in `erpnext-wrapper/.env`.
- First admin: `cd backend && yarn admin:create` (already done on the iMac).
- **Swagger test login (dev example only):** `test@yopmail.com` / `Test@123` (it is the example in the login endpoint). The owner's real admin login is theirs: never create tokens for it.
- Do **not** run ERPNext's setup wizard by hand. The Wrapper runs `setup_complete` once when the first company is created. Company "Shree Krishna Textiles" (abbr SKT) already exists in ERPNext.
- Tests: in each app `yarn lint`, `yarn typecheck`, `yarn test` (unit), `yarn test:e2e`.

---

## 6. GitHub flow and CI

- Repo: `krushik21/Accounting_Software`. Issues #1-10 = SETUP-001..010 (milestone "Phase 0 – Setup"); labels and five phase milestones exist.
- **From now on:** branch from `develop`, PR into `develop`. `main` is protected (owner manages branch protection and merges `develop` → `main` when they decide).
- Branch names: `feature/<MODULE>-<topic>`, `fix/<MODULE>-<topic>`, `docs/<MODULE>-<topic>` (see CONTRIBUTING.md).
- Commits: `type(scope): ID short description`, e.g. `feat(backend): REQ-CUS-001 create customer`.
- PRs: title `ID: summary`, fill `.github/pull_request_template.md`, update BRD / register / changelog / tech docs **in the same PR**. Squash merge.
- **CI** (`.github/workflows/ci.yml`): runs on every pull request (and on push to `main`). Detects changed areas, then per app (backend, wrapper): install, lint, typecheck, unit tests, e2e tests (with a Postgres service); plus erpnext/infra config checks and docs checks. PRs must be green before merge.
  - Note: CI does **not** run on a direct push to `develop` today. If the owner wants that, add `develop` to `on.push.branches` (ask first).

---

## 7. Postman collection (ERPNext reference)

- File: [docs/postman/ERPNext_API_Automation.postman_collection.json](postman/ERPNext_API_Automation.postman_collection.json), guide: [docs/postman/README.md](postman/README.md).
- The owner's collection of **496 requests** that call **ERPNext's REST API directly** (company, masters, items, PO/PR/PI, SO/DN/SI, returns, payments, journals, reports...).
- Use it as the **reference for how ERPNext calls should look** when building Wrapper endpoints. It is **not** the contract of our own APIs, and only the Wrapper may call ERPNext.
- Pattern: Check existing (`GET /api/resource/<DocType>?filters=`) → Create if missing (`POST /api/v2/document/<DocType>`) → Get → optional Update (`PUT`) → Verify. Bulk via `frappe.client.insert_many` / `bulk_update`.
- Not in it: GST tax templates (India Compliance creates them), company Bank Account doc, Item Attribute/variants, GST HSN Code, Item Price.
- Keys go only in a local Postman environment (`base_url`, `api_key`, `api_secret`), never in the repo.

---

## 8. Swagger response-doc rule (REQ-API-003, every module)

Every endpoint in both apps must document **all real success and error responses** (description, example, shared error schema) using the helpers in `src/common/api-responses.ts` (`ApiSuccess`, `ApiError` and shortcuts). `test/api-docs.e2e-spec.ts` **fails CI** if a new endpoint is missing them.

---

## 9. Owner's working rules (follow strictly)

1. **BRD-first.** Understand → document in BRD → **owner approves** → design → build → test → update BRD. No code for a requirement that is not **APPROVED** in the register. **Never mark anything APPROVED without the owner's explicit confirmation.** Unconfirmed items stay labelled DRAFT / ASSUMPTION.
2. **Ask one question at a time.** Explain accounting and ERPNext terms simply. Recommend an option.
3. **Step by step.** Explain the next step and get the owner's OK before doing it or editing the BRD.
4. Requirement IDs `REQ-<MODULE>-<NNN>`, never reused. Keep superseded decisions in history; never overwrite them.
5. **One PR per module.** Keep the module PR open and add review changes, iMac fixes and test records to it. Merge only when the owner says. Exception: tiny changes (e.g. Swagger example text) may be merged once CI is green.
6. **Cross-check each module against official docs** (ERPNext v16 docs.frappe.io/erpnext, Frappe, India Compliance docs.indiacompliance.app) and list the pages used in the module BRD's "checked against the official documentation" section.
7. **Production-grade, standard solutions only.** No temporary hacks.
8. Work **only** in `krushik21/Accounting_Software` and only in its folder on the iMac.
9. Never: commit secrets, call ERPNext from `backend/` or `frontend/`, touch ERPNext's MariaDB, or re-implement accounting/GST calculation outside ERPNext.

---

## 10. Module status (2026-12-15)

| Module | Status |
|---|---|
| Phase 0 setup (SETUP-001..010) | **Done**, passed on iMac |
| Admin auth (REQ-AUTH-001..005) | **Done**, passed on iMac. AUTH-006 deprecated (security events in app log). AUTH-007 password reset (Q-019) and AUTH-008 lockout (Q-020) open, owner skipped: do not assume. Password min 8 chars. |
| Company setup (REQ-COM-001..007) | **Done**, passed on iMac with real ERPNext. COM-006 (edit contact details) not yet tested on real ERPNext. |
| Default masters part 1 (bank accounts, payment terms, readiness) | **Merged** (PR #42), iMac pass |
| Default masters part 2 (payment modes, lists/units, sales defaults) | **Merged** (PR #45), iMac test on main pending |
| Default masters remaining | MST-006 settings (PO/SO not required, supplier bill no unique, GST round-off off, perpetual inventory off), MST-007 T&C, MST-008 print details, MST-009 TDS/TCS (Q-026) |
| Items (REQ-ITM-001..011) | **Merged** (PR #47): items, variants, attributes, units, HSN/SAC + GST rates (global), shared HSN catalog import, ERPNext sync. **iMac test pending**; fixes go in one follow-up PR. Owner decisions in ITEM_MANAGEMENT.md. |
| **Customers (REQ-CUS)** | **Next.** Only one-line DRAFT. Start with BRD questions. |
| **Suppliers (REQ-SUP)** | Next after customers. One-line DRAFT. |
| Purchase, Sales, Stock, GST, Reports | DRAFT step flows in PUR/SAL BRDs; not started |

---

## 11. Open questions (see OPEN_QUESTIONS.md for full list)

Q-001 who uses it (own / clients / SaaS) · Q-003/Q-004 user roles and permissions · Q-005/Q-017 may anyone use ERPNext desk directly · Q-010 number of warehouses · Q-011 data import · Q-012 target date · Q-013 key reports · Q-014 hosting/volume · Q-019 password reset · Q-020 lockout · Q-024 negative stock (stock module) · Q-025 e-invoice / e-way bill (before sales invoices) · Q-026 TDS/TCS · Q-027 closing stock valuation.

---

## 12. Pending items to remember

- **Queue scaling for 10+ companies** (per-company lanes, concurrency and rate limits, isolation, monitoring, load test): **after** the full single-company flow is built and tested.
- **Invoice idempotency keys:** build them **with** the invoice modules (don't defer).
- ADR-016 invoice/payment sync mode: decide when purchase/sales starts.
- iMac tests pending: MST part 2, Items, COM-006.
- Dependabot PRs (TypeScript 7, actions bumps) are open; **don't merge TypeScript 7** (breaks tooling).

---

## 13. How to start as a new agent

1. Check out `develop`, read sections 1 and 9 above, then the BRD.
2. Ask the owner which step to take next (likely: iMac test of Items / MST part 2, or start the Customers BRD).
3. For a new module: copy `_MODULE_TEMPLATE.md`, ask the owner questions one at a time, check official docs, write DRAFT requirements, get approval, then build the whole module in one PR into `develop` with Swagger docs and tests.
