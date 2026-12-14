# Project Setup Plan (Phase 0)

**Status:** APPROVED by owner (krunal suresh, 2026-12-14).
**Date:** 2026-12-14
**Scope:** Create the repository, the four application folders, the documentation and the GitHub working process. **No business features.** Business questions (Q-018 onwards) are parked until each module's development starts, per owner 2026-12-14.

---

## 1. What we will create

One GitHub repository (monorepo, confirms ADR-008) holding four independently deployable parts plus docs:

```
accounting-software/
├── frontend/              Next.js + TypeScript (port 3000)
├── backend/               Main Backend, NestJS + TypeScript (port 3001)
├── erpnext-wrapper/       ERPNext Wrapper, NestJS + TypeScript (port 3002)
├── erpnext/               ERPNext v16 + India Compliance: Docker build + compose config only
│   ├── apps.json            erpnext (version-16) + india_compliance (version-16 branch)
│   ├── compose.override.yml
│   ├── scripts/             build-image.sh, backup-site.sh, install-app-on-site.sh
│   ├── .env.example
│   └── README.md
├── docs/                  everything already written (BRD, ARCHITECTURE, DATABASE, API, INTEGRATION, DEVELOPMENT, TESTING)
├── infra/
│   └── docker-compose.dev.yml   PostgreSQL (main DB + wrapper DB), optional containers for the 3 apps
├── .github/               issue templates, PR template, CI workflows, CODEOWNERS, dependabot
├── .gitignore  .editorconfig  README.md  CONTRIBUTING.md
```

Choices (RECOMMENDED, change if you prefer):

| Topic | Recommendation | Why |
|---|---|---|
| Node.js | 24 LTS, pinned in `.nvmrc` | current long-term support line |
| Package manager | **Yarn** (owner, 2026-12-14): Yarn 4 enabled through Node's corepack, `nodeLinker: node-modules` for full NestJS/Next.js compatibility, **one `yarn.lock` per app** (no shared workspace) | NestJS and Next.js work with npm, Yarn or pnpm equally; Yarn chosen by owner. Separate lockfiles keep the three apps independent |
| ERPNext in repo | Do **not** copy frappe_docker into the repo. `erpnext/` holds only our config; the build script clones frappe_docker at a pinned version and builds a custom image with `apps.json` | frappe_docker is large and updated upstream; we keep only what is ours |
| Existing ERPNext on your machine | **Fresh start (owner, 2026-12-14):** the existing Docker setup and its sites/companies (frontend, business-a.local, business-b.local) are removed and ERPNext v16 + India Compliance is installed fresh. **No backup** (owner, 2026-12-14). Before deleting, I show you the list of containers, volumes and sites that will be removed, and delete only after your go-ahead | clean base with India Compliance from day one |
| Wrapper DB | Separate database `erp_wrapper_db` on the same PostgreSQL server (ADR-011) | |
| ORM | **Prisma** (ADR-006, owner 2026-12-14) | typed queries, readable schema and migrations |

## 2. GitHub working process

### 2.1 Branches
- `main`: protected. No direct pushes; changes only through pull requests with passing checks and your approval.
- Short-lived branches from `main`, named by type and ticket:
  - `feat/REQ-CUS-001-create-customer`
  - `setup/SETUP-003-wrapper-scaffold`
  - `docs/REQ-ARC-011-contract-update`
  - `fix/123-short-description`
- Merge method: squash merge, so each PR = one commit on `main` titled with its ticket.
- Releases: tags `v0.1.0` etc. once something is deployable.

### 2.2 Tickets (GitHub Issues)
Every piece of work has an issue, and every issue points to a BRD requirement ID. Nothing is worked on without a ticket.

| Issue template | Used for | Must contain |
|---|---|---|
| Requirement | A BRD requirement moving to design/development | Requirement ID, link to BRD section, BRD status (must be APPROVED to start coding), acceptance criteria |
| Task | Setup or technical work | Related requirement/ADR ID, done-when checklist |
| Bug | Defects | Steps, expected vs actual, affected requirement ID |
| Change request | Change to an approved requirement | Old vs new, affected IDs, impact (follows BRD change-management rule) |

**Labels**
- App: `app:frontend`, `app:backend`, `app:wrapper`, `app:erpnext`, `docs`
- Type: `type:requirement`, `type:task`, `type:bug`, `type:change-request`
- BRD gate: `brd:draft`, `brd:approved` (coding only on `brd:approved`)
- Priority: `p1`, `p2`, `p3`

**Milestones** follow your build order: Phase 0 Setup → Phase 1 Company and masters → Phase 2 Purchase cycle → Phase 3 Sales cycle → Phase 4 Records, reports and GST.

**Board:** one GitHub Project with columns Backlog → Ready (BRD approved) → In progress → In review → Testing → Done. Columns mirror the register's development statuses.

### 2.3 Pull requests
- One PR per ticket; title `SETUP-003: Scaffold ERPNext Wrapper` or `REQ-CUS-001: Create customer`.
- PR template checklist:
  - Linked issue (`Closes #N`) and requirement IDs
  - Requirement is APPROVED in the BRD
  - BRD / register / changelog updated if behaviour changed
  - API, database and integration docs updated if contracts changed
  - Tests added and passing; for accounting changes, ERPNext ledger impact verified (not just a 200 response)
  - No secrets, no `.env` files
- Review: you approve every PR before merge. I open PRs, fix review comments and CI failures, and report.
- CODEOWNERS: you own everything, so you're automatically requested on every PR.

### 2.4 Commits
Conventional style with ticket id: `feat(backend): REQ-CUS-001 add customer DTO validation`.

### 2.5 CI (GitHub Actions)
One workflow (`.github/workflows/ci.yml`). Jobs run only for the areas a PR changes, and a final **`CI result`** job is the single required check for `main`:

| Workflow | Runs |
|---|---|
| frontend-ci | `yarn install --immutable`, lint, type-check, test, build |
| backend-ci | `yarn install --immutable`, lint, type-check, unit tests, e2e tests against a PostgreSQL service container, build |
| wrapper-ci | `yarn install --immutable`, lint, type-check, unit tests (ERPNext mocked), contract test against its OpenAPI spec, build |
| erpnext-ci | validate `apps.json` and compose files; image build on manual trigger only (it is slow and heavy) |
| docs-ci | markdown lint and broken-link check |

Also: Dependabot for npm and GitHub Actions, GitHub secret scanning, branch protection requiring these checks.

## 3. Setup tickets and order (each = one issue + one PR)

| Ticket | Work | Depends on |
|---|---|---|
| SETUP-001 | Repo skeleton: folders, README, CONTRIBUTING, .gitignore, .editorconfig, .nvmrc; move existing docs into `docs/` | repo connected |
| SETUP-002 | GitHub process: issue templates, PR template, labels, milestones, CODEOWNERS, branch protection, project board | SETUP-001 |
| SETUP-003 | `erpnext/`: apps.json (ERPNext v16 + India Compliance), build script, compose override, backup script, README | SETUP-001 |
| SETUP-004 | ERPNext fresh start on your machine: (1) inspect existing containers, volumes and sites; (2) list exactly what will be deleted (no backup, per owner); (3) **wait for your confirmation**; (4) remove old containers, volumes and sites; (5) build custom image ERPNext v16 + India Compliance; (6) create the new site and company, API user + key; (7) verify API access | SETUP-003, runs on your computer |
| SETUP-005 | `infra/docker-compose.dev.yml`: PostgreSQL with `accounting_db` and `erp_wrapper_db` | SETUP-001 |
| SETUP-006 | Scaffold `erpnext-wrapper/`: NestJS, config, health endpoints, response/error envelope, correlation-id, service-auth guard stub, ERPNext client with one read call, Wrapper DB connection | SETUP-004, SETUP-005, ADR-006, ADR-012 |
| SETUP-007 | Scaffold `backend/`: NestJS, config, PostgreSQL + ORM, health endpoint, AccountingEngineClient calling Wrapper health | SETUP-006, ADR-006 |
| SETUP-008 | **DEFERRED (owner, 2026-12-14)** until all backend testing is complete. Scaffold `frontend/`: Next.js, central API client, layout shell, health page calling backend | backend testing complete |
| SETUP-009 | CI workflows for backend, wrapper, erpnext config and docs (frontend CI added with SETUP-008) | SETUP-006, SETUP-007 |
| SETUP-010 | End-to-end check **with Swagger UI** (owner decision 2026-12-14, replaces Postman): backend → wrapper → ERPNext round trip via `/api/health/ready`, same correlation id in all logs; result recorded in docs/TESTING/ | SETUP-004..007, SETUP-009 |

Phase 0 is done when SETUP-010 passes.

### 3.1 Backend-first approach (owner decision, 2026-12-14)
- Build and test the **backend and Wrapper first**; all APIs are tested with **Swagger UI** (`/api/docs` on the backend, `/api/v1/docs` on the Wrapper, enabled with `SWAGGER_ENABLED=true` in development). *Changed 2026-12-14 from Postman collections, owner decision.*
- The **frontend is built only after all backend testing is complete** (SETUP-008 and every UI screen deferred).
- After Phase 0, the next work is **Authentication (admin login)**: the AUTH module BRD (first admin user, login, roles; `users`, `roles`, `permissions` tables) is written and approved before any code.
- **Company setup** comes after Authentication and is discussed with the owner before it starts.

Superseded wording (kept for history): "SETUP-010 End-to-end check: frontend → backend → wrapper → ERPNext round trip" and "Feature work (Phase 1) starts only after that, beginning with the Company Setup BRD questions." 

## 4. What I need from you
1. Approve this plan (or tell me what to change).
2. Create an empty **private** GitHub repository (suggested name `accounting-software`) and connect GitHub to Claude, so I can attach the repo, push branches, open issues and PRs.
3. Later, for SETUP-004: allow access to your computer, because Docker runs there; and confirm the deletion of the old ERPNext setup after seeing the list.
4. Before SETUP-006: two short decisions, ORM (ADR-006) and service-to-service auth (ADR-012). I'll bring a comparison for each.
