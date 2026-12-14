> **SUPERSEDED on 2026-12-14 by ADR-001 (Separate NestJS ERPNext Wrapper).** Kept for change history only. The current architecture is [../ARCHITECTURE.md](../ARCHITECTURE.md).

# Technical Architecture (DRAFT)

**Status:** DRAFT, not approved. Source: owner's "Project Understanding & Technical Setup Guide" (shared 2026-12-14). Items marked DECISION PENDING are tracked in [ARCHITECTURE_DECISIONS.md](../ARCHITECTURE_DECISIONS.md).

## 1. Components (from the guide)

```
Next.js (3000)  ──REST──▶  NestJS (3001)  ──REST──▶  ERPNext v16 (8080, Docker)
                              │                          │
                          PostgreSQL (5432)          MariaDB (inside Docker)
```

| Component | Responsibility | Must NOT |
|---|---|---|
| Next.js (React, TypeScript) | All screens, forms, dashboards, report display; one central API client | Talk to ERPNext directly; hold any secrets |
| NestJS (TypeScript, REST, modular monolith) | Auth, users/roles, masters (customers, suppliers, items), sales/purchase workflows, validations, business rules, ERPNext integration, sync logs | Write ERPNext HTTP calls inside business modules; touch MariaDB; re-implement accounting calculations |
| ERPNext v16 (Frappe, Docker via frappe_docker / pwd.yml) | Chart of accounts, ledgers, journal entries, sales/purchase invoices, receivables/payables, payment entries, bank transactions, stock accounting, GST, financial reports | Be used as the primary backend by the frontend |
| PostgreSQL | Application data owned by NestJS | |
| MariaDB | ERPNext's own data | Be read or written by anything except ERPNext |

## 2. Data ownership (from the guide)

| Data | Primary owner |
|---|---|
| Users, roles, permissions, authentication | NestJS / PostgreSQL |
| Customers, suppliers, items, business masters | NestJS / PostgreSQL (mirrored to ERPNext when needed for accounting) |
| Sales and purchase workflows (orders, delivery notes, receipts) | NestJS / PostgreSQL |
| Chart of accounts, general ledger, journal entries, GST accounting, financial reports | ERPNext / MariaDB |

Every mirrored record keeps the ERPNext document name in PostgreSQL (`erp_document_mappings`).

## 3. ERPNext integration layer (from the guide)

One NestJS module `integrations/erpnext/` (client, config, auth, types, constants, adapters, services, dto, interfaces). Business services call it; it calls ERPNext.
Required: central config, env-based credentials, request/response validation, timeouts, error handling, retries only for safe transient failures, idempotency on document creation, redacted request/response logs, document mapping, sync status (`PENDING`, `PROCESSING`, `SUCCESS`, `FAILED`, `RETRY_REQUIRED`). No automatic retry of anything that could create duplicate accounting entries without idempotency protection.

## 4. ERPNext Docker infrastructure (from the guide)

Existing frappe_docker setup (pwd.yml) with services frontend, backend, websocket, db, redis-cache, redis-queue, queue-short, queue-long, scheduler. Existing sites: `frontend`, `business-a.local`, `business-b.local`. Keep all services; inspect before changing; never delete sites or volumes without approval.

## 4a. GST (DECIDED, ADR-004)

ERPNext v16 runs with the **India Compliance** app installed, which provides Indian GST handling and reports. This requires a custom frappe_docker image.

## 5. Multi-company / multi-tenancy (DECISION PENDING: ADR-003)

The guide says the product should eventually support multiple businesses, with an explicit mapping from an application company to an ERPNext company and site, and no mixing of transactions. Whether that means one ERPNext site with many companies, or one site per business, is not decided.

## 6. Standards (from the guide)

TypeScript everywhere; controllers / services / repositories / DTOs separated; no business logic in controllers; central config and env vars; no hard-coded URLs or credentials; reusable components; consistent error handling and validation; automated tests; architecture decisions documented. Modular monolith, no microservices without a clear need.

## 7. Security (from the guide)

Frontend: no secrets, protected routes, secure sessions. NestJS: authentication, RBAC, input validation, rate limiting, secure password hashing, audit logs. ERPNext: least-privilege integration user, DB not public, internal services on Docker networks.

## 8. Proposed repository layout (from the guide, deferred)

`accounting-software/` with `frontend/`, `backend/`, `erpnext/frappe_docker/`, `docs/`. Per the owner (2026-12-14), no repository is created until the BRD and architecture are approved; whether this is one repo or three is ADR-007.

## 9. Setup phases (from the guide, deferred)

Inspect environment → frontend → backend → ERPNext → integration → end-to-end check. Deferred by the owner until architecture approval.
