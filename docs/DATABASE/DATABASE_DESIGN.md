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

**Rule (ADR-018, owner 2026-12-15):** reference data that is the same for every company and not changed per company (official lists, GST law) lives in **GLOBAL** tables without `company_id`, stored once for all companies. Everything a company owns or chooses is **COMPANY**-scoped with `company_id`. Every new table in a module's design is marked GLOBAL or COMPANY.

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

### 2.5 DEFAULT MASTERS tables (APPROVED by owner 2026-12-14: 4 typed tables; REQ-MST-001..009)

Every table below has `company_id` (FK → companies), the standard sync columns from ADR-007 (`sync_status` PENDING / PROCESSING / SUCCESS / RETRY_REQUIRED / FAILED, `sync_error`), `erp_name` (the ERPNext record it maps to), `created_by_id`, `created_at`, `updated_at`. Records are disabled with `is_active = false`, never deleted. Each change is queued in `sync_jobs`. REQ-MST-001 (readiness check) needs no table: it reads ERPNext live.

**`company_bank_accounts`** (REQ-MST-002): the company's own bank accounts.
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| bank_name | text | e.g. HDFC Bank → ERPNext Bank |
| account_name | text | name of the ledger, e.g. "HDFC Current" → ledger "HDFC Current - SKT" under "Bank Accounts" |
| account_number | text | unique per company |
| ifsc | text | checked: 4 letters, 0, 6 letters/digits |
| branch | text, null | |
| is_default | boolean | at most one per company; becomes the company's default bank account |
| erp_ledger, erp_bank_account | text, null | ERPNext Account and Bank Account names |

**`payment_terms_templates`** (REQ-MST-004)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | text | e.g. "Net 30 Days"; unique per company |
| credit_days | integer | 0–365; 100% due that many days after the invoice date (instalments later if needed) |
| is_default | boolean | at most one per company |

**`master_list_entries`** (REQ-MST-005, 009): one table for the simple lists.
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| list_type | enum CUSTOMER_GROUP / SUPPLIER_GROUP / ITEM_GROUP / TERRITORY / UOM / WAREHOUSE / TDS_CATEGORY | TDS_CATEGORY (REQ-MST-009): the ERPNext tax withholding categories the business uses (e.g. 194Q); ERPNext keeps the official rates and limits |
| name | text | unique per company + list_type |
| parent_name | text, null | for groups, territories, warehouses |
| whole_number_only | boolean | UOM only (Roll, Piece = true; Meter, Kg = false) |
| origin | enum ERPNEXT_DEFAULT / ADDED | ERPNext's own defaults are imported once so the API lists everything |

**`company_settings`** (REQ-MST-003, 005, 006, 007, 008, 009): one row per company.
| Column | Type | Notes |
|---|---|---|
| company_id | uuid PK, FK | |
| default_customer_group_id, default_territory_id | uuid FK → master_list_entries, null | sales defaults. Each has a companion `*_type` column so the FK (id, list_type) only accepts a CUSTOMER_GROUP / TERRITORY entry (CHECK) |
| bank_transfer_account_id, cheque_account_id, upi_account_id | uuid FK → company_bank_accounts, null | MST-003: bank account behind each payment mode (Cash uses the company cash ledger) |
| tds_payable_ledger | text, null | MST-009: ERPNext ledger for TDS deducted (only if Q-026 is yes) |
| po_required_for_purchase_invoice | boolean, null | Q-021 (null = not decided) |
| so_required_for_sales_invoice | boolean, null | Q-022 |
| supplier_bill_no_unique | boolean, null | Q-023 |
| negative_stock_allowed | boolean | Q-024; ERPNext default false |
| gst_round_off_per_component | boolean | ERPNext default false |
| terms_and_conditions | text, null | MST-007, printed on invoices |
| msme_udyam_no, lut_no | text, null | MST-008 registrations printed on the invoice |
| print_bank_account_id | uuid FK → company_bank_accounts, null | MST-008 bank details printed on the invoice |
| logo_file, signature_file | text, null | MST-008: file stored in ERPNext (via the Wrapper); we keep its reference |

**Database rules (migration `20261214120000_default_masters`, built 2026-12-14):** partial unique indexes allow one `is_default` bank account and one default payment terms per company; CHECK on the IFSC format; CHECK `credit_days` 0–365; the sales-default type checks above. Plain unique keys: bank account number and account name per company, payment terms name per company, list entry name per company + list type.
History: the first version of this section (2026-12-14) had `default_customer_group` / `default_territory` as text names; changed to typed FKs during the build so a deleted or renamed entry cannot leave a dangling name.

**Design choice (owner, 2026-12-14):** 4 typed tables instead of the first proposal's 6. `payment_modes` (always the same four rows) became three columns on `company_settings`; `tax_withholding_categories` was dropped because ERPNext already holds the official TDS sections and rates (a copy could drift when rates change). Generic JSON tables and "lists only in ERPNext" were rejected: no database checks, and the second breaks the ADR-007 sync standard.

### 2.6 ITEM tables (APPROVED by owner 2026-12-15 06:05 UTC; REQ-ITM-001..010)

Scope: `items`, `item_units`, `item_attributes`, `item_attribute_values`, `item_attribute_links` are COMPANY; `hsn_codes`, `hsn_tax_rates`, `hsn_catalog` are GLOBAL (ADR-018). Company tables follow §2.5: `company_id`, sync columns (ADR-007) where the record goes to ERPNext, `erp_name`, `created_by_id`, timestamps, `is_active` instead of delete.

**`items`** (REQ-ITM-001, 002, 004, 005, 007, 008, 009)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| item_code | text | unique per company; typed (plain/main items) or generated (variants) |
| item_name, description | text, text null | |
| item_type | enum GOODS / SERVICE | |
| item_group_id (+ type) | uuid FK → master_list_entries | composite FK checks ITEM_GROUP |
| stock_uom_id (+ type) | uuid FK → master_list_entries | composite FK checks UOM |
| hsn_code_id | uuid FK → hsn_codes | |
| can_buy, can_sell | boolean | |
| has_variants | boolean | true = main item (template), never on bills |
| variant_of_id | uuid FK → items, null | set on variants; CHECK not both has_variants and variant_of |
| track_lots | boolean | GOODS only (CHECK) |
| standard_selling_rate, standard_buying_rate | numeric(18,2) null | before GST, our app only |
| is_used | boolean | set by the usage hook when a document first uses the item; drives the lock rules |

**`item_units`** (REQ-ITM-005): extra buying/selling units. id, item_id FK, uom_id (+ type) FK, conversion_factor numeric(18,6) null, is_variable boolean; CHECK exactly one of factor / is_variable; unique (item_id, uom_id). Our app only.

**`item_attributes`** (REQ-ITM-003): id, name (unique per company), is_numeric, from_range, to_range, increment numeric null (CHECK for numeric), is_active, erp_name, sync columns.

**`item_attribute_values`**: id, attribute_id FK, value, abbreviation (unique per attribute, letters/digits ≤ 10), sort_order.

**`item_attribute_links`** (REQ-ITM-004): id, item_id FK, attribute_id FK, value text null (null on a main item = "uses this option"; set on a variant = its value); unique (item_id, attribute_id).

**`hsn_codes`** (REQ-ITM-006) — **GLOBAL** (ADR-018, changed 2026-12-15 06:27 UTC from company-scoped): id, code (6 or 8 digits, owner Q-028), description, kind GOODS / SERVICE (SERVICE when it starts with 99), is_active; unique (code). Not synced as such: the Wrapper checks/creates the ERPNext GST HSN Code while syncing an item.

**`hsn_tax_rates`** — **GLOBAL** (ADR-018): id, hsn_code_id FK, valid_from date, min_net_rate, max_net_rate numeric(18,2) null, gst_rate numeric(5,2) (0/5/18/40), gst_treatment enum TAXABLE / NIL_RATED / EXEMPT / NON_GST, created_by_id, created_at; CHECKs: treatment vs rate, max > min; unique (hsn_code_id, valid_from, min_net_rate); overlapping bands on one date refused by the service. Rows are never edited; a new dated row replaces an old one from its date.

**`hsn_catalog`** — **GLOBAL** (REQ-ITM-011, owner 2026-12-15 06:23 UTC; ADR-018): the official HSN/SAC list shared by all companies (no company_id). code text PK (2–8 digits), description, kind GOODS / SERVICE, imported_at. Filled by the import call from ERPNext; read-only otherwise. `hsn_codes.code` must be in it once it has rows.

Sync entity types added to `sync_jobs`: ITEM_ATTRIBUTE, ITEM. An HSN rate row queues one ITEM job per item using that code.

### 2.7 CUSTOMER tables (APPROVED 2026-12-16; REQ-CUS-001..008)

Scope: all COMPANY tables (`company_id`, sync columns where sent to ERPNext, `created_by_id`, timestamps, `is_active` instead of delete). `customer_addresses` and `customer_contacts` use the exact same shared party shape as `supplier_addresses` and `supplier_contacts`.

- **`customers`** (`id`, `company_id`, `code` `CUST-0001`, `name`, `customer_type` (`PartyType` / `SupplierType` enum), `customer_group_id` -> `master_list_entries(CUSTOMER_GROUP)`, `territory_id` -> `master_list_entries(TERRITORY)`, `gst_category`, `gstin`, `pan`, `payment_terms_id`, `credit_limit` `Decimal(14,2) null`, `notes`, `is_used`, `is_active`, `erp_name`, `sync_status`, `sync_error`)
- **`customer_addresses`** (shared address shape: `address_type`, `title`, `line1`, `line2`, `city`, `state_code`, `pincode`, `country`, `gstin`, `is_primary`, `is_active`, `erp_name`)
- **`customer_contacts`** (shared contact shape: `first_name`, `last_name`, `email`, `mobile`, `phone`, `is_primary`, `is_active`, `erp_name`)
- **`customer_bank_accounts`** (`bank_name`, `account_holder_name`, `account_number`, `ifsc`, `branch`, `is_default`, `is_active`, `erp_bank_account`, `sync_status`, `sync_error`)

Sync entity types added to `sync_jobs`: `CUSTOMER`, `CUSTOMER_BANK_ACCOUNT`.

### 2.8 SUPPLIER tables (APPROVED by owner 2026-12-15 09:29 UTC; REQ-SUP-001..011)

Scope: all COMPANY tables (company_id, sync columns where sent to ERPNext, created_by_id, timestamps, `is_active` instead of delete). Address and contact columns are the SHARED party shape agreed with the Customers module (same columns in `customer_addresses` / `customer_contacts`).

**`suppliers`** (REQ-SUP-001, 005, 006, 008, 009, 010)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| code | text | unique per company; auto SUPP-0001 (SHARED, DRAFT) |
| name | text | unique per company, case-insensitive (unique index on lower(name)) |
| supplier_type | enum COMPANY / INDIVIDUAL / PARTNERSHIP / PROPRIETORSHIP | |
| supplier_group_id (+ type) | uuid FK → master_list_entries | composite FK checks SUPPLIER_GROUP |
| gst_category | enum (8 India Compliance values) | |
| gstin | text null | CHECK required for registered categories, null for UNREGISTERED / OVERSEAS |
| pan | text null | CHECK format; = GSTIN chars 3–12 when GSTIN set |
| payment_terms_id | uuid FK → payment_terms_templates, null | null = company default |
| tds_category_id (+ type) | uuid FK → master_list_entries, null | composite FK checks TDS_CATEGORY; CHECK pan not null when set |
| reverse_charge | boolean | our app only |
| msme_type | enum NONE / MICRO / SMALL / MEDIUM | our app only |
| udyam_no | text null | CHECK format, required when msme_type ≠ NONE |
| notes | text null | |
| is_used | boolean | set by purchase modules; drives the lock rules |
| erp_name, sync_status, sync_error | | ADR-007 |

**`supplier_addresses`** (REQ-SUP-002): id, supplier_id FK, address_type BILLING / SHIPPING, title, line1, line2, city, state_code (2-digit GST code), pincode (6 digits CHECK), country, gstin null, is_primary, is_active, erp_name. Partial unique index: one active primary BILLING per supplier. Synced inside the supplier's job.

**`supplier_contacts`** (REQ-SUP-003): id, supplier_id FK, first_name, last_name, email, mobile, phone, is_primary, is_active, erp_name. Partial unique index: one active primary per supplier. Synced inside the supplier's job.

**`supplier_bank_accounts`** (REQ-SUP-004): id, supplier_id FK, bank_name, account_holder_name, account_number (6–18 digits CHECK), ifsc (CHECK like company_bank_accounts), branch, is_default, is_active, erp_bank_account, sync columns. Unique (supplier_id, account_number); partial unique index: one active default per supplier.

### 2.9 PURCHASE & STOCK tables (APPROVED 2026-12-16; REQ-PUR-001..007)

Scope: all COMPANY tables. Orders, receipts, returns, and stock ledger stay in PostgreSQL only (`ADR-017`); Purchase Invoices, Debit Notes, and Supplier Payments sync to ERPNext via `sync_jobs`.

- **`purchase_orders`** & **`purchase_order_items`**: `code` (`PO-0001`), `supplier_id`, `order_date`, `expected_date`, `payment_terms_id`, `status` (`DRAFT` / `SUBMITTED` / `PARTIALLY_RECEIVED` / `RECEIVED` / `CANCELLED`), `total_amount`.
- **`purchase_receipts`** & **`purchase_receipt_items`**: `code` (`PR-0001`), `supplier_id`, `purchase_order_id?`, `warehouse_id`, `receipt_date`, `supplier_challan_no`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `lot_number?`, `total_amount`.
- **`purchase_returns`** & **`purchase_return_items`**: `code` (`PRET-0001`), `purchase_receipt_id`, `supplier_id`, `return_date`, `reason`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `total_amount`.
- **`stock_ledger_entries`**: `company_id`, `item_id`, `warehouse_id`, `uom_id`, `lot_number`, `voucher_type` (`PURCHASE_RECEIPT` / `PURCHASE_RETURN` / ...), `voucher_id`, `qty_delta` (`+` on receipt, `-` on return), `rate`, `posting_date`.
- **`purchase_invoices`** & **`purchase_invoice_items`**: `code` (`PINV-0001`), `supplier_id`, `purchase_order_id?`, `purchase_receipt_id?`, `bill_no`, `bill_date`, `posting_date`, `payment_terms_id?`, `apply_tds`, `tds_category_id?`, `subtotal`, `cgst_amount`, `sgst_amount`, `igst_amount`, `tds_amount`, `total_amount`, `paid_amount`, `outstanding_amount`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `erp_name`, `sync_status`, `sync_error`.
- **`debit_notes`** & **`debit_note_items`**: `code` (`DN-0001`), `purchase_invoice_id`, `supplier_id`, `posting_date`, `reason`, `subtotal`, `cgst_amount`, `sgst_amount`, `igst_amount`, `total_amount`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `erp_name`, `sync_status`, `sync_error`.
- **`supplier_payments`** & **`supplier_payment_allocations`**: `code` (`PAY-0001`), `supplier_id`, `posting_date`, `mode_of_payment`, `bank_account_id?`, `amount`, `reference_no`, `reference_date`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `erp_name`, `sync_status`, `sync_error`.

Sync entity types added to `sync_jobs`: `PURCHASE_INVOICE`, `DEBIT_NOTE`, `SUPPLIER_PAYMENT`.

### 2.10 SALES tables (APPROVED 2026-12-16; REQ-SAL-001..007)

Scope: all COMPANY tables. Orders, delivery notes, sales returns, and stock ledger stay in PostgreSQL only (`ADR-017`); Sales Invoices, Credit Notes, and Customer Payments sync to ERPNext via `sync_jobs`.

- **`sales_orders`** & **`sales_order_items`**: `code` (`SO-0001`), `customer_id`, `order_date`, `expected_date`, `payment_terms_id`, `status` (`DRAFT` / `SUBMITTED` / `PARTIALLY_DELIVERED` / `DELIVERED` / `CANCELLED`), `total_amount`.
- **`delivery_notes`** & **`delivery_note_items`**: `code` (`DLN-0001`), `customer_id`, `sales_order_id?`, `warehouse_id`, `delivery_date`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `lot_number?`, `total_amount`.
- **`sales_returns`** & **`sales_return_items`**: `code` (`SRET-0001`), `delivery_note_id`, `customer_id`, `return_date`, `reason`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `total_amount`.
- **`sales_invoices`** & **`sales_invoice_items`**: `code` (`SINV-0001`), `customer_id`, `sales_order_id?`, `delivery_note_id?`, `posting_date`, `payment_terms_id?`, `subtotal`, `cgst_amount`, `sgst_amount`, `igst_amount`, `total_amount`, `paid_amount`, `outstanding_amount`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `erp_name`, `sync_status`, `sync_error`.
- **`credit_notes`** & **`credit_note_items`**: `code` (`CN-0001`), `sales_invoice_id`, `customer_id`, `posting_date`, `reason`, `subtotal`, `cgst_amount`, `sgst_amount`, `igst_amount`, `total_amount`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `erp_name`, `sync_status`, `sync_error`.
- **`customer_payments`** & **`customer_payment_allocations`**: `code` (`REC-0001`), `customer_id`, `posting_date`, `mode_of_payment`, `bank_account_id?`, `amount`, `reference_no`, `reference_date`, `status` (`DRAFT` / `SUBMITTED` / `CANCELLED`), `erp_name`, `sync_status`, `sync_error`.

Sync entity types added to `sync_jobs`: `SALES_INVOICE`, `CREDIT_NOTE`, `CUSTOMER_PAYMENT`.

**TDS sections** (REQ-SUP-007): rows in the existing `master_list_entries` with list_type TDS_CATEGORY, origin ERPNEXT_DEFAULT, erp_name = ERPNext Tax Withholding Category name. The TDS payable ledger is the existing `company_settings.tds_payable_ledger`.

Sync entity types added to `sync_jobs`: SUPPLIER (with addresses + contacts), SUPPLIER_BANK_ACCOUNT, TDS_CATEGORY (adds the company ledger row in ERPNext).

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
