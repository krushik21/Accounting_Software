# Architecture Decisions Register (ADR)

**Last updated:** 2026-12-14

Pending decisions are presented to the owner one at a time with options and a recommendation; nothing is decided silently.

> **Renumbering note (2026-12-14):** The owner asked that the Wrapper decision be ADR-001. The earlier pending items were shifted by one (old ADR-001 → ADR-002 … old ADR-009 → ADR-010). The pre-renumbering register is kept in [history/ARCHITECTURE_DECISIONS_pre-ADR001.md](history/ARCHITECTURE_DECISIONS_pre-ADR001.md). India Compliance, formerly ADR-004, is now **ADR-005**.

## Decided

### ADR-001: Adopt Separate NestJS ERPNext Wrapper – Architecture 1
- **Status:** APPROVED BY PROJECT OWNER (krunal suresh, 2026-12-14)
- **Decision:** Four components: Next.js → Main Backend (NestJS) → ERPNext Wrapper (separate, independent NestJS app) → ERPNext. The Main Backend never calls ERPNext. All ERPNext-specific knowledge (endpoints, auth, payloads, DocTypes, site mapping, retries, idempotency, integration logs) lives in the Wrapper, which exposes its own versioned REST API.
- **Reason:** Isolate ERPNext, keep credentials in one place, allow ERPNext upgrade or replacement with limited impact on the Main Backend, let the Wrapper be built, tested and deployed independently.
- **Supersedes:** v1 design in which an `integrations/erpnext` module lived inside the single NestJS backend (setup guide §5). See [history/ARCHITECTURE_v1_SUPERSEDED.md](history/ARCHITECTURE_v1_SUPERSEDED.md).
- **Consequences:** extra network hop; need for service-to-service auth (ADR-012), contract versioning and sharing (ADR-013), Wrapper data store decision (ADR-011), distributed idempotency (see ARCHITECTURE.md §3.1).

### ADR-010: Cancel and correction rule for posted documents
- **Status:** DECIDED BY PROJECT OWNER (2026-12-18); the tax-law parts still need CA confirmation.
- **Decision:** A draft can be edited or deleted freely. A submitted document is never edited. It is cancelled (when nothing depends on it) or corrected with a reversing document. Every cancel needs a reason and records who and when; the cancelled document stays visible and its number is never reused.
  - Orders, receipts, deliveries, returns (app only): cancel while nothing depends on them; stock is reversed with opposite ledger lines (history kept) and order quantities are given back.
  - Invoices: a direct cancel only on the day the invoice was made, with no payment, no note against it, and the books open. After that: debit/credit note plus a new invoice.
  - Debit/credit notes and payments: cancel, restoring the invoice balance. A supplier payment on a bill whose TDS was probably already deposited (after the 7th of the next month) is blocked: ask the CA.
  - **Books lock:** company setting `booksLockedUntil`, set after filing a GST return. Nothing dated on or before it may be added or cancelled.
  - Synced documents are cancelled in ERPNext (docstatus 2) through the existing outbox; a document cancelled before it ever reached ERPNext is simply skipped, and a draft in ERPNext is deleted.
- **Open:** the app does not record TDS deposits, so the "7th of the next month" rule is an assumption; bank reconciliation is not in the app, so "not reconciled" is not checked; staff roles (Q-003).

### ADR-005: GST support via India Compliance (was ADR-004)
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14)
- **Decision:** ERPNext v16 runs with the India Compliance app. Needs a custom frappe_docker image. Installing it on existing sites needs owner go-ahead and a backup first. E-invoice / e-way bill use still open (Q-008).
- **Effect of ADR-001:** GST field mapping (GSTIN, HSN/SAC, tax templates) lives in the Wrapper; the Main Backend uses neutral field names (e.g. `taxId`, `hsnCode`).

### ADR-011: Wrapper has its own small database
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14, decision card)
- **Decision:** Option B. A separate database or schema on the same PostgreSQL server at first, owned only by the Wrapper. It holds the tenant → ERPNext site/company registry, idempotency records, and operation status (plus integration logs if they don't go to a log system). It holds **no copy of master data**. Credentials stay in a secret store or env, referenced by `secret_ref`.
- **Rejected:** Option A (no DB: config + logs + ERPNext reference field). Kept as an extra safety check: our reference is also written onto ERPNext documents.
- **Detail:** [../DATABASE/DATABASE_DESIGN.md](../DATABASE/DATABASE_DESIGN.md) §3. Table columns are finalised in the design phase.

### ADR-008: Monorepo
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14)
- **Decision:** One repository with frontend/, backend/, erpnext-wrapper/, erpnext/, docs/. Each app independently buildable and deployable (own package.json and lockfile). See ../DEVELOPMENT/PROJECT_SETUP_PLAN.md.

### ADR-006: Prisma as the database library
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14, decision card)
- **Decision:** Prisma for both the Main Backend (`accounting_db`) and the Wrapper (`erp_wrapper_db`), each with its own `schema.prisma` and migrations. Money amounts use `Decimal`, never floating point.
- **Rejected:** TypeORM.

### ADR-012: Service-to-service auth with short-lived signed tokens
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14)
- **Decision:** The Main Backend signs a JWT for every Wrapper call with an **Ed25519** private key (`alg: EdDSA`). The Wrapper holds only the public key, so a leaked Wrapper config cannot mint tokens.
- **Claims:** `iss` (caller id, allow-listed), `aud` = `erpnext-wrapper`, `iat`, `exp` (≤ 5 min), `jti`, `tid` (tenant, must match `X-Tenant-Id`), `uid` (acting user, audit only).
- **Plus:** the Wrapper stays on the internal network only.
- **Rejected:** static shared API key.

### ADR-009: User authentication in the Main Backend
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14, decision card "Short token + refresh")
- **Decision:** Admin users live in our PostgreSQL. Login with email + password (Argon2id hash). Short-lived access JWT (15 min) plus a rotating refresh token (up to 7 days) stored hashed in `refresh_sessions`, so logout or disabling a user revokes access at once.
- **Separate from:** ERPNext users (not used) and ADR-012 service tokens (backend to Wrapper only).
- **Rejected:** a single 8-hour token (cannot be revoked before it expires).

### ADR-007: Master-data sync to accounting = transactional outbox + background worker
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14, "yes update": production standard, not temporary)
- **Scope:** master data and setup: company, customers, suppliers, items (and similar). Transactional documents are ADR-016 (pending).
- **Decision:**
  1. The business change and a `sync_jobs` row are saved in **one database transaction** (outbox). The API answers at once; it never waits for ERPNext.
  2. A **sync worker** in the Main Backend sends due jobs to the Wrapper. It claims jobs with `FOR UPDATE SKIP LOCKED`, so several backend instances can run safely, and keeps the jobs of one record **in order** (a later change waits for an earlier one).
  3. Standard statuses on jobs and on the record: **PENDING, PROCESSING, SUCCESS, RETRY_REQUIRED, FAILED**.
  4. Temporary failures (Wrapper/ERPNext down, timeouts) are retried automatically with exponential backoff (5 s, 10 s, 20 s … capped at 15 min, ±20% jitter), up to 8 attempts. Permanent failures (validation, conflict) go straight to FAILED. Jobs left PROCESSING by a crashed worker are released after 10 minutes (was 5; raised 2026-12-14 because the first company setup can take several minutes).
  5. Every job carries a fixed **idempotency key**, so a retry never creates anything twice; Wrapper operations check before they create.
  6. Admins see the queue (`GET /api/sync-jobs`) and retry FAILED jobs (`POST /api/sync-jobs/{id}/retry`, or the record's own retry endpoint). Waiting edits to the same record are merged into one job.
- **Rejected:** calling the Wrapper inside the user's request (the app would wait on ERPNext and fail when it is down).
- **Supersedes:** company setup's first draft, which called the Wrapper synchronously (never merged).

### ADR-017: ERPNext is the accounting engine only; operations and stock live in our app
- **Status:** APPROVED BY PROJECT OWNER (2026-12-14, owner's own words: "the po, and purchase receipt, so, delivery note and etc all are create in our app and db only pi and si will create in both our app db and erpnext"; "we use erpnext as only accounting software ... stock inventory management we manage in our app backend not in erpnext"; returns: owner tapped "No, our app only" and 11 seconds later wrote "yes create credit/debit notes in ERPNext too", which is the answer recorded).
- **Decision:**
  1. Purchase orders, purchase receipts, sales orders, delivery notes and the goods side of returns are created and kept **only in our app and PostgreSQL**. They are never sent to ERPNext.
  2. **Purchase invoices, sales invoices, credit notes (sales returns), debit notes (purchase returns) and payments** are saved in our database **and** posted to ERPNext (accounts and GST).
  3. **Stock and inventory** (quantities, warehouses, movements, valuation) are managed **only in our backend**. In ERPNext, items are non-stock items, invoices do not update stock, and perpetual inventory is switched off for the company.
  4. Returns: the goods movement stays in our app; the credit or debit note goes to ERPNext as well, so party balances and GST returns are complete.
  5. Closing stock for the balance sheet and profit comes from our app and is posted to ERPNext periodically (periodic inventory); method and frequency open (Q-027).
- **Supersedes:** MASTER_BRD §5.0 first-release flows as written on 2026-12-14 (PO → PR → PI → payment and SO → DN → SI → payment all in ERPNext). Kept in that file's history.
- **Affects:** ADR-016 (now only invoices and payments need a sync model), REQ-PUR-001..004, REQ-SAL-001..004, REQ-MST-005/006, Q-021, Q-022, Q-024.

### ADR-018: Shared (global) reference tables for data that is the same for every company
- **Status:** APPROVED BY PROJECT OWNER (2026-12-15 06:27 UTC, owner's words: "make our db structure like the masters table like hsn or others that will use for all company and same not changed than we have create that one one db and use for all company ... and also for future consideration").
- **Decision:**
  1. Reference data that is the same for every company and is not changed per company (it comes from law or an official list) is kept **once**, in global tables **without `company_id`**, and used by all companies.
  2. Data a company owns or chooses (its items, customers, groups, options and values, bank accounts, settings, documents) stays company-scoped with `company_id`.
  3. Global tables are changed only by an admin or an import from the official source; a change applies to every company (for example a new GST rate row re-sends the items of every company that use the code).
  4. Each new module's DB design says for every new table whether it is GLOBAL or COMPANY, and why.
- **Applied now (PR 47):** `hsn_catalog` (official HSN/SAC list), `hsn_codes` and `hsn_tax_rates` (HSN/SAC codes with their dated GST rates; GST law is national). Company-scoped: `items`, `item_units`, `item_attributes` and values (each company defines its own colours, sizes).
- **Future candidates (decided when their module starts):** Indian states with GST state codes, countries, GST UQC units for e-way bill/GSTR-1, TDS sections and rates (today read live from ERPNext, REQ-MST-009), banks/IFSC list. The existing company-scoped `master_list_entries` UOM list (REQ-MST-005, merged) stays as it is unless the owner asks to change it.

## Pending

| ID | Decision | Why it matters | Options | Recommendation | Status |
|---|---|---|---|---|---|
| ADR-002 (was 001) | Source of truth for stock quantities and movements | Delivery notes and receipts are in PostgreSQL, but ERPNext keeps the stock ledger. ERPNext's stock value is only correct if it receives every stock document. The Wrapper API already lists delivery-notes and purchase-receipts, which suggests pushing them. | (a) Main Backend owns workflow, every stock movement pushed via Wrapper; (b) ERPNext owns stock, Main Backend reads; (c) no perpetual inventory | (a), but depends on Q-010 / Q-015 | PENDING |
| ADR-003 (was 002) | Invoice totals / GST preview before saving | ERPNext calculates GST; the user needs totals while typing. | (a) Wrapper `POST /sales-invoices/calculate` runs ERPNext calculation without saving; (b) Main Backend estimates, ERPNext figures win | (a), to keep one source of tax logic | PENDING |
| ADR-004 (was 003) | Tenant mapping: one ERPNext site with many companies, or one site per business | Isolation, backups, upgrades, cost. Now owned by the Wrapper. | (a) one site, many companies; (b) site per business; (c) mixed | **Decided 2026-12-22 (owner): (b) one ERPNext site per company**, many sites on one ERPNext server. Reason: ERPNext items, units, customers, suppliers, banks and TDS categories are shared across a site, so two companies on one site overwrote each other. The admin pastes the site's address, name and API key when creating the company; the Wrapper keeps the key encrypted. Automatic site creation is a later change. Plan: [DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md](../DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md) | DECIDED |
| ADR-016 (new) | Sync model for transactional documents sent to ERPNext: since ADR-017 only purchase/sales invoices, credit/debit notes and payments | The user usually needs the accounting answer (GST amounts, document number) right away; split out of ADR-007 when master-data sync was decided. | (a) synchronous call with outbox as fallback; (b) outbox only, UI shows posting status | Design when the purchase/sales modules start | PENDING |
| ADR-013 (new) | How Main Backend and Wrapper share the API contract | Avoid code coupling yet keep types in sync. | (a) OpenAPI spec published by Wrapper, client generated in Main Backend; (b) shared TypeScript package in monorepo | (a) | PENDING |
| ADR-014 (new) | Wrapper port and runtime placement | Ports 3000/3001/8080 taken. | 3002 / other | 3002 | PENDING |
| ADR-015 (new) | Who provisions a new business in ERPNext (company and, if needed, site) | Creating an ERPNext site is a server-side bench command, not a REST call. Creating a company is a REST call. | (a) Wrapper creates company via API, sites created by an ops script; (b) all manual | Depends on ADR-004 | PENDING |
