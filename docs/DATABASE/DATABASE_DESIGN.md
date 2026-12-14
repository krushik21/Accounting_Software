# Database Design

**Version:** 0.1 (architecture level only; no tables are final)
**Status:** DRAFT. Table lists below are *candidates* from the owner's guide and the Wrapper change request; columns are designed per module only after the module requirements are APPROVED.
**Architecture:** ADR-001, Separate NestJS ERPNext Wrapper.

## 1. Three data stores, three owners

| Store | Owner app | Holds | Accessed by |
|---|---|---|---|
| PostgreSQL – main | Main Backend | Business data | Main Backend only |
| Wrapper DB (PostgreSQL, separate DB/schema) | ERPNext Wrapper | Integration operating data only | Wrapper only (ADR-011 APPROVED) |
| MariaDB | ERPNext | Accounting data | ERPNext only. **Never** read or written by either NestJS app. |

No app reads another app's database. Data moves only through APIs.

## 2. PostgreSQL – Main Backend (CONFIRMED scope, candidate tables)

| Area | Candidate tables (from guide) | Notes |
|---|---|---|
| Identity | users, refresh_sessions (APPROVED, built: §2.2). roles/permissions tables deferred until staff roles exist | audit_events dropped by owner 2026-12-14 |
| Tenancy | companies | business-level company; ERPNext site/company details are *not* stored here (Wrapper owns them) |
| Masters | customers, suppliers, items, item_groups, units_of_measure, warehouses | GST fields stored with neutral names (e.g. tax_id, hsn_code) |
| Workflows | sales_orders, sales_order_items, purchase_orders, purchase_order_items, delivery_notes, purchase_receipts | invoices and payments tables to be added when their requirements are written |
| Settings | application_settings | |
| Integration (changed by ADR-001) | `accounting_references` (was `erp_document_mappings`), `accounting_sync_status` (was `erp_sync_logs`) | see §2.1 |

### 2.1 Changed by ADR-001
- **Before (v1):** `erp_document_mappings` and `erp_sync_logs` stored ERPNext names and full request/response logs in the main DB.
- **Now (PROPOSED):**
  - `accounting_references`: entity_type, entity_id, external_ref (opaque string returned by the Wrapper), external_status, last_synced_at, idempotency_key. Engine-neutral names so the Main Backend does not depend on ERPNext.
  - Application-level status lives on the business record itself (e.g. invoice.accounting_status = NOT_POSTED / POSTING / POSTED / POSTING_FAILED / CANCELLED). Exact statuses are set per module requirement.
  - Detailed HTTP request/response logs move to the Wrapper. The Main Backend keeps only business audit entries.

### 2.2 AUTH tables (APPROVED by owner 2026-12-14; migration `20261214100000_auth_admin_login`)

**`users`** (REQ-AUTH-001, 002)
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| email | text, unique | lower-case |
| password_hash | text | Argon2id; plain password never stored |
| full_name | text | |
| role | enum `UserRole` (`ADMIN`), default ADMIN | more roles later |
| is_active | boolean, default true | false blocks login and ends sessions |
| created_by_id | UUID, nullable, FK users.id (ON DELETE SET NULL) | empty for the first admin |
| created_at, updated_at | timestamptz(3) | |

**`refresh_sessions`** (REQ-AUTH-003)
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | carried as `sid` in the access token |
| user_id | UUID, FK users.id (ON DELETE CASCADE), indexed | |
| token_hash | text, unique | SHA-256 of the refresh token; replaced on every refresh |
| expires_at | timestamptz(3) | 7 days after login |
| revoked_at | timestamptz(3), nullable | logout or admin disabled |
| last_used_at | timestamptz(3), nullable | last refresh |
| created_at | timestamptz(3) | |

**History:** the approved draft also had `audit_events`; the owner removed it the same day ("audit_events not needed"). Security events go to the application log.

### 2.3 COMPANY table (APPROVED by owner 2026-12-14; migration `20261214110000_company_setup`)

**`companies`** (REQ-COM-001..007). First release holds one row. Its `id` is the tenant id sent to the Wrapper.
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | tenant id for accounting calls |
| name | text, unique | also the ERPNext company name; locked |
| abbreviation | text | 2–10 capitals/digits; ERPNext adds it to ledger names; locked |
| legal_name | text | locked |
| gstin | text, unique | checked (format, check digit, state); locked |
| pan | text | characters 3–12 of GSTIN; locked |
| state_code | text | GST state code; locked |
| address_line1, address_line2, city, pincode | text | editable |
| phone, email | text, nullable | editable |
| books_start_date | date | books start fresh from here; locked |
| currency | text, default INR | |
| sync_status | enum SyncStatus (PENDING / PROCESSING / SUCCESS / RETRY_REQUIRED / FAILED) | status of the oldest unfinished sync job, or SUCCESS |
| sync_error | text, nullable | reason of the last failure |
| accounting_ready_at | timestamptz, nullable | when the company was created in accounting |
| created_by_id | UUID FK users.id, nullable (ON DELETE SET NULL) | |
| created_at, updated_at | timestamptz(3) | |

**History:** first draft (approved earlier the same day) had `setup_status` PENDING/READY/FAILED and `setup_error`; replaced by the standard sync columns when the owner chose the outbox standard (ADR-007).

### 2.4 Sync outbox: `sync_jobs` (ADR-007, REQ-ARC-014; same migration)
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| tenant_id | text | company id sent to the Wrapper |
| entity_type, entity_id | text | e.g. COMPANY + company id; jobs of one entity run in order |
| operation | text | e.g. COMPANY_SETUP, COMPANY_CONTACT_UPDATE |
| payload | jsonb | engine-neutral request body |
| idempotency_key | text, unique | same on every attempt |
| status | enum SyncStatus | PENDING, PROCESSING, SUCCESS, RETRY_REQUIRED, FAILED |
| attempts, max_attempts | int (0, 8) | |
| next_attempt_at | timestamptz | backoff schedule |
| locked_at, locked_by | timestamptz, text | worker claim; stale after 10 min (`SYNC_STALE_LOCK_MS`) |
| last_error | text | |
| correlation_id | text | from the original request |
| created_by_id | UUID | admin who made the change |
| created_at, updated_at, completed_at | timestamptz | |
Indexes: (status, next_attempt_at), (entity_type, entity_id, created_at).

## 3. Wrapper data store (ADR-011: APPROVED 2026-12-14, Option B chosen)

What the Wrapper must remember:

| Need | Why | Can it live without a DB? |
|---|---|---|
| Tenant → ERPNext site URL + company + credential reference | Route every request to the right books | Yes at first (config file / env), but every new business means editing config and redeploying |
| ERPNext API credentials | Call ERPNext | Should be in a secret store or env, not a DB table in plain text either way |
| Idempotency records (key → result) | Prevent duplicate invoices when a call is retried | Partly: store our key in a custom field on the ERPNext document and search before create. Works, but needs a custom field on every DocType and a search per call, and is weaker under concurrent retries |
| Integration logs (redacted) | Debugging, audit | Yes: structured logs to stdout / log system |
| Operation status for async or bulk jobs | Report progress of bulk or retried jobs | No, needs persistent storage |

**Option A – no database (config + secrets + logs + ERPNext reference field).** Fewer moving parts now. Weak points: idempotency under concurrency, onboarding a new business requires a redeploy, no bulk job tracking.

**Option B – small dedicated store (CHOSEN by owner, 2026-12-14).** A separate database or schema on the same PostgreSQL server at first (can move later), owned only by the Wrapper. It does **not** copy any master data.

| Candidate table | Purpose | Key fields |
|---|---|---|
| tenant_erp_sites | Tenant → site, company, credential reference, active flag | tenant_id (from Main Backend), site_url, erp_company, secret_ref, status |
| idempotency_records | One result per key | idempotency_key, tenant_id, operation, request_hash, status, external_ref, response_snapshot, expires_at |
| integration_operations | Status of async / bulk / retried operations | operation_id, correlation_id, tenant_id, operation, status (PENDING, PROCESSING, SUCCESS, FAILED, RETRY_REQUIRED), attempts, last_error_code |
| integration_logs (optional) | Redacted request/response logs if not sent to a log system | correlation_id, direction, status_code, duration_ms, redacted body |

Also, belt and braces in both options: write our reference into the ERPNext document (e.g. a custom field) so duplicates can be detected from ERPNext itself.

**Relationships across stores:** tenant_id and entity ids are plain values passed in API calls; there are no cross-database foreign keys.

**Sync responsibility:** Main Backend decides *when* to sync and holds the business truth; the Wrapper holds the technical truth of each call. A reconciliation job (design phase) compares them.

### 3.1 Built: `tenants` (APPROVED 2026-12-14; migration `20261214110000_tenants` in erpnext-wrapper)
| Column | Type | Notes |
|---|---|---|
| tenant_id | text PK | the Main Backend's company id |
| erp_company | text, unique | company name in ERPNext |
| status | enum ACTIVE / INACTIVE | |
| created_at, updated_at | timestamptz(3) | |

Site URL and credentials stay in the Wrapper's `.env` for the first release (one site). `idempotency_records` and `integration_operations` are not built yet: company setup is idempotent by checking ERPNext before each create.

## 4. MariaDB – ERPNext
Holds companies, chart of accounts, GL entries, vouchers, stock ledger, GST data (India Compliance), reports. Managed only by ERPNext. Backups via frappe_docker / bench procedures.
