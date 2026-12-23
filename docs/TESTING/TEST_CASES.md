# Test Cases

Each test case maps to a requirement or setup ticket. Results are recorded with date, environment and commit. History is kept; rows are never overwritten.

## TC-SETUP-010: Full chain health check via Swagger

| Field | Value |
|---|---|
| Ticket / requirements | SETUP-010 (#10); REQ-ARC-010, REQ-ARC-013, REQ-SEC-003, REQ-GEN-004 |
| Environment | Owner's iMac: Node 24.24.0, Yarn 4.19.0, ERPNext 16.63 + India Compliance 16.12 at :8080 (site accounting.localhost), PostgreSQL on :5434 |
| Steps | 1. Start the Wrapper (3002) and backend (3001) with `SWAGGER_ENABLED=true`. 2. In Swagger at http://localhost:3001/api/docs call `GET /api/health/ready` with header `X-Correlation-Id: setup-010`. 3. Call the Wrapper's `/api/v1/health/ready` without a token, then with a `yarn token:dev dev-tenant` token. |
| Expected | Backend returns 200 with database, Wrapper, ERPNext and ERPNext login checks all true, and `meta.correlationId` = setup-010. Wrapper rejects a missing token with 401 and accepts a valid one. `setup-010` appears in both apps' logs. |

### Results

| Date | Commit | Result | Notes |
|---|---|---|---|
| 2026-12-14 | 8bdd32a (main) | PARTIAL | Backend ready 200, all checks true (database, accountingEngine, Wrapper database, erpnext, erpnextAuth), correlationId echoed. Both Swagger pages 200. Wrapper: no token → 401 UNAUTHORIZED_SERVICE; dev token → 200, ERPNext user erpnext-wrapper@accounting.local, caller main-backend. **Failed:** neither app logged the correlation ID. Fix: per-request log line with correlation ID in both apps (this PR). |
| 2026-12-14 | a8baa88 (main) | PASS | Re-run after PR #20. Backend 200, all checks true, correlationId echoed. Logs: backend `GET /api/health/ready 200 275.4ms correlationId=setup-010`; Wrapper `GET /api/v1/health/ready 200 167.6ms correlationId=setup-010`. Both Swagger pages 200. |

## TC-AUTH: Admin login (REQ-AUTH-001..005)

Automated: `backend/test/auth.e2e-spec.ts` (real PostgreSQL), `backend/test/health.e2e-spec.ts`, unit tests in `backend/src/auth/*.spec.ts` and `backend/src/cli/*.spec.ts`. Test names are grouped by requirement ID.

| Requirement | What is checked |
|---|---|
| REQ-AUTH-001 | Login with email (any case) + password returns tokens; wrong password and unknown email give the same 401; malformed body 400; protected routes 401 without or with a bad token; health public; Argon2id hash, no plain password |
| REQ-AUTH-002 | `/auth/me` shows role ADMIN |
| REQ-AUTH-003 | Access token 15 min; refresh rotates (old refresh token rejected); refresh hash stored, 7-day expiry; logout ends access and refresh at once; expired session refused; foreign/expired/garbage tokens rejected |
| REQ-AUTH-004 | Setup command creates the first admin and refuses a second run; input validation; no sign-up endpoint |
| REQ-AUTH-005 | Create admin (createdBy recorded), duplicate email 409, password < 8 chars 400, 8 chars accepted, list; disable cuts access, refresh and login at once; re-enable restores login; cannot disable self 409; unknown id 404, bad id 400 |

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-14 | feature/AUTH-admin-login, sandbox PostgreSQL 16 | PASS | backend unit 16/16, e2e 21/21. Live check: `admin:create` created the first admin and refused a second; login → `/auth/me` 200; no token 401; Swagger 200; `[Security]` log lines with correlation ID. |
| 2026-12-14 | bb5c4c2 (main), owner's iMac | PASS | After PR #30: argon2 built on install; `/health/ready` 200; `/auth/me` without token 401. Owner ran `yarn admin:create` (password hidden), logged in via Swagger and called `/auth/me`: "yes working" (owner). |

## TC-COM: Company setup (REQ-COM-001..016) and sync standard (REQ-ARC-014)

Automated: `backend/test/companies.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a scripted recorder, sync worker driven by the test), `backend/src/sync/*.spec.ts`, `backend/src/companies/gstin.spec.ts`, `erpnext-wrapper/test/companies.e2e-spec.ts` (real Wrapper DB, fake ERPNext, real service tokens), `erpnext-wrapper/src/companies/*.spec.ts`.

| Requirement | What is checked |
|---|---|
| REQ-COM-001 / REQ-ARC-014 | Login required; create answers at once with PENDING and sends nothing; one COMPANY_SETUP job with tenant = company id and key `company-setup:<id>`; worker sends it, company SUCCESS + accountingReady |
| REQ-COM-002 | More than one company can be set up, each with its own short code, name and GSTIN; a repeated short code, GSTIN or name is refused (409) |
| REQ-COM-008..012 | Create saves the pasted key with the accounting service first (for the company's own id) and then the company; the key and secret appear nowhere in the answer, the company row, the sync queue or the setup request; nothing is created when the connection fails; a refused company (duplicate GSTIN) removes the saved key; a duplicate short code is refused before anything is sent; test endpoint saves nothing; change key works for the same site only, retries waiting jobs, and is refused for a company on the shared site. Wrapper: key encrypted and tamper-proof; address guard (https, no internal addresses, no login in the address); each check (address, key, permission, ERPNext 16 + India Compliance, site free, shared site refused); two companies go to their own site and key; a new company without a connection never falls back to the shared site; TDS Receivable ledger created at setup and before a receipt with TDS |
| REQ-COM-017 | Helper (node test): no token refused; one creation per site; another company gets no key; no key for a site it did not create; unsafe or reserved names refused; failed creation can be retried. Accounting service: off without a helper; key saved and never returned. Backend e2e: own site in lower case; setup starts once. Screen: one button, finishes by itself, Try Again. Manual: helper run against real ERPNext with a throwaway site |
| REQ-COM-013 | Backend e2e: a company is saved with only its site name and has no sync job (waiting state, `awaitingConnection`); a site name already used by another company (any letter case) is refused with the other company's name; the first key saved connects it and queues one `COMPANY_SETUP` job; a second save is a change of key and queues nothing new; the key test uses the company's own id, so a site it already owns is not reported as used by another company; contact edits while waiting are saved but not sent. Frontend: create form asks no key; connect step (Open ERPNext opens the address's key page only for a valid address, Test connection, Save & Set Up Company, plain failures); company list labels and buttons; setup screens by state (connect, books, failed with plain reason, retrying by itself) |
| REQ-COM-014 | Backend e2e (7 tests): deleting needs the exact name; a company with any saved record (found in every table that has a company column) is refused with the counts in plain words; a job being sent right now is refused; a company with nothing saved is deleted with its settings, bank accounts, payment terms, list entries, counters and sync jobs; the accounting service is told to forget the saved key (best effort: a failure there does not stop the delete). Wrapper: forget removes the tenant and its key. Frontend: name must be typed (any case/spacing), server refusal shown inline, the browser forgets the company and returns to the list |
| REQ-COM-015 | Frontend: standard lists copied in when the step opens and the usual choices selected (top-level groups never offered); Skip for now saves nothing; with no bank typed only terms and sales defaults are saved; with a bank: bank, terms, wait until ERPNext has it, then sales defaults, in that order; a half-filled bank is explained field by field; a refused bank is explained and Try again saves nothing twice; the server's words are shown for a refusal; credit days 0 to 365 |
| REQ-COM-016 | Frontend: the sidebar card says Settings and opens the panel; Change company, Log out, Delete company (admin only); the panel and the delete box are closed when the page is left and found closed on return (after Change company, after Log out and signing in again, after the Back button); the company list is not stuck on "Opening" when it is shown again; "Add company" form is gone when the list is shown again |
| REQ-COM-003 | GSTIN missing 400; wrong check digit and state mismatch 400 with reasons; nothing saved or queued; known valid GSTINs pass |
| REQ-COM-004 | Wrapper: ERPNext company INR, India, standard chart; fiscal year April–March; state name from code. Sets ERPNext's default company (Global Defaults) when empty, never overwrites one. On a new ERPNext site, first-time setup runs once with the company details (country, currency, time zone, chart, fiscal year, GSTIN) and is not repeated on retry; a failed setup is retried and finishes |
| REQ-COM-005 | Start date required, YYYY-MM-DD only |
| REQ-COM-006 | Contact edit (address, and phone/email on the ERPNext Company too) saved at once (PENDING), sent later; quick edits merged into one job with the latest values; locked fields refused; an edit made while setup is retrying is sent after setup (order kept) |
| REQ-COM-007 / REQ-ARC-014 | Temporary failure → RETRY_REQUIRED with later next attempt, not picked early, succeeds when due, same idempotency key; max attempts → FAILED; permanent rejection → FAILED at once; company retry and `/sync-jobs/{id}/retry` work (409 when nothing to retry, 404 unknown); 3 concurrent workers send a job once; stale PROCESSING job recovered; backoff and retryable rules unit-tested |

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-14 | feature/COM-company-setup (first, synchronous draft) | PASS | Superseded by the outbox version below. |
| 2026-12-14 | feature/COM-company-setup (outbox), sandbox PostgreSQL 16 | PASS | backend unit 22, e2e 38; Wrapper unit 30, e2e 8. Live: create → PENDING, SUCCESS within 2 s; contact edit → SUCCESS; ERPNext stopped → RETRY_REQUIRED "ENGINE_UNAVAILABLE: ERPNext is unreachable"; ERPNext back → SUCCESS on attempt 2. |
| 2026-12-14 | main 1a29dde, iMac, real ERPNext 16 + India Compliance | FAIL | COMPANY_SETUP FAILED: ERPNext 417 "Could not find Warehouse Type: Transit" (first-time setup never ran on the site). Fixed in fix/COM-erpnext-first-setup. |
| 2026-12-14 | main 7925b57, iMac | FAIL | Setup check got ERPNext 403 ("Installed Application" is a child table, not listable over REST); 403 was reported as "rejected credentials" and retried 7 times. Fixed in fix/COM-setup-check-permission: read the "Installed Applications" single doc; 403 is now ENGINE_PERMISSION_DENIED (not retried). |
| 2026-12-14 | main 25f147b, iMac | FAIL | First-time setup ran but ERPNext refused Accounts Settings (403): the Wrapper user had only System Manager. Rolled back by ERPNext, nothing saved. Reported correctly as ENGINE_PERMISSION_DENIED. |
| 2026-12-14 | main 25f147b, iMac, Wrapper user + Accounts/Stock/Sales/Purchase/Item Manager (owner approved) | **PASS** | Retry → SUCCESS. setup_complete 18.6 s, then Company update, Fiscal Year 2026-2027, Address. ERPNext: company SKT (INR, India, Registered Regular, GSTIN + PAN), 114 accounts incl. 16 GST, 2 cost centers, 5 warehouses, billing address GST state 24, 4+4 GST sales/purchase templates and 7 item tax templates, all apps setup complete, audit trail on. Wrapper tenant ACTIVE. |
| 2026-12-14 12:36 UTC | main, iMac, fresh company on an already set-up site | PASS with gap | SUCCESS on first attempt (setup step skipped). Gap: Global Defaults default_company left empty on this path. Fixed in fix/COM-global-default-company. |
| 2026-12-16 | develop (614e372), iMac, real ERPNext 16 + India Compliance | **PASS** | REQ-COM-006: `PATCH /api/companies/current` rejected locked field (`name`) with `400 VALIDATION_FAILED`; contact update (`addressLine2`, `phone`, `email`) synced `SUCCESS`. Verified in ERPNext: `Company` (`phone_no`, `email`) and `Address` (`address_line2`, `phone`, `email_id`) updated. |
| 2026-12-22 | feat/company-setup-flow, PostgreSQL 16 (scratch database), no real ERPNext | PASS (automated only) | REQ-COM-013..016: backend 255 tests (company e2e and API snapshot 47), wrapper 115 passed and 5 skipped, frontend 219. **Not tried in a browser or on a real second ERPNext site**; the "Open ERPNext" link target is unchecked. |

## TC-MST: Default masters, first part (REQ-MST-001, 002, 004)

Automated: `backend/test/masters.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder, worker driven by the test), `erpnext-wrapper/src/masters/masters.service.spec.ts` (fake ERPNext). Database rules checked by hand on PostgreSQL 16 (second default, bad IFSC, credit days 400, wrong list type for a sales default: all refused).

| Requirement | What is checked |
|---|---|
| REQ-MST-002 | Login and a ready company required; saved at once (first account default, IFSC upper-cased), synced in the background, ERPNext ledger and bank account names stored; bad IFSC / account number 400; duplicate 409; a new default replaces the old one and both are resynced; default cannot be disabled; name fields cannot change; accounting down → RETRY_REQUIRED, retry-sync → SUCCESS. Wrapper: bank, ledger under Bank Accounts, company Bank Account, company default; retry writes nothing; finishes after a failure part-way; disabling disables ledger and bank account |
| REQ-MST-004 | Create, duplicate 409, credit days over 365 400, change credit days, switch default. Wrapper: term + template 100% after N days, company default set and cleared, retry writes nothing |
| REQ-MST-001 | Readiness: not ready while a master is unsynced; accounting's items added. Wrapper: a fresh company shows bank, terms, payment modes (UPI missing), sales defaults, GST accounts, default ledgers missing; turns green as masters are added |

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-14 | feature/MST-default-masters, sandbox PostgreSQL 16 | PASS | backend unit 22, e2e 46 (8 new); Wrapper unit 48 (10 new), e2e 8. Real ERPNext run on the iMac after merge. |
| 2026-12-15 | main 69ab97a, iMac, real ERPNext 16 + India Compliance | **PASS** | Bank account and payment terms each synced on attempt 1. ERPNext: Bank "HDFC Bank"; ledger "HDFC Current A/c - SKT" under "Bank Accounts - SKT" (Bank, INR, leaf); Bank Account "HDFC Current A/c - HDFC Bank" (company account, default, IFSC set); Company default_bank_account and payment_terms = Net 30 Days; Payment Term 30 days 100% after invoice date, template with 1 row. Readiness not yet called. Gaps for part 2 confirmed: Cheque, Credit Card, Wire Transfer, Bank Draft without accounts; no UPI mode. |

## TC-MST part 2: Payment modes and lists (REQ-MST-003, 005)

Automated: `backend/test/masters.e2e-spec.ts`, `erpnext-wrapper/src/masters/masters.service.spec.ts`.

| Requirement | What is checked |
|---|---|
| REQ-MST-005 | Import of accounting defaults (leaf groups, territories, enabled units) stored as synced, repeat imports nothing; new group under its root and new unit with whole-number rule synced in the background; warehouse kept in our app with no sync; duplicate 409; whole-number on a group 400; TDS category and unknown types 400. Wrapper: creates group once under the root, unit with rule, disabling a unit, warehouse refused |
| REQ-MST-003 | Payment modes default to the default bank account; a bank account not yet in accounting refused (409); payload carries ledger names. Wrapper: Cash → cash ledger, Cheque row added next to other companies' rows, Bank Transfer and UPI created (type Bank); repeat writes nothing; readiness payment modes and sales defaults turn green |
| REQ-MST-002 edit rule (2026-12-15) | Unused account: account name and number changed, sent with the old ERPNext names, new names stored; used account (hook): number change 409, IFSC/branch still editable. Wrapper: ledger renamed (no second ledger), bank account renamed and relinked, number updated, new bank created, company default follows |
| REQ-MST-005 sales defaults | Default customer group and territory saved and sent as ERPNext names; wrong list type 400; the territory in use cannot be disabled |

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-15 | feature/MST-part2, sandbox PostgreSQL 16 | PASS | backend unit 22, e2e 50; Wrapper unit 53 (5 new incl. rename), e2e 8. Real ERPNext run on the iMac after merge. |
| 2026-12-16 | fix/MST-wrapper-master-roles, iMac, real ERPNext 16 + India Compliance | **PASS** | `import-defaults` imported `CUSTOMER_GROUP: 4`, `SUPPLIER_GROUP: 7`, `ITEM_GROUP: 5`, `TERRITORY: 2`, `UOM: 239` (0 on repeat). Created `Roll`/`Piece` (`wholeNumberOnly: true`), `Wholesale`, `Fabric Mills`, `Fabrics`, `Gujarat`, and local-only `Ring Road Godown`. Initial `Wholesale` sync hit 403 (`Sales Master Manager` / `Purchase Master Manager` missing on Wrapper user); added both roles in `erpnext/scripts/create-wrapper-user.sh` and ran `retry-sync` → `SUCCESS`. `PUT /api/masters/settings` synced `Cash`/`Bank Transfer`/`Cheque`/`UPI` + `Wholesale`/`Gujarat`; disabling sales-default territory refused (`409`). Verified in ERPNext: `Mode of Payment Account`, `Selling Settings`, groups/territory/UOMs present; `Ring Road Godown - SKT` absent (`ADR-017`). Readiness turned green for `payment_modes` and `sales_defaults`. |

## TC-MST part 3: Business rules, terms & conditions, and invoice print details (REQ-MST-006..008)

Automated: `erpnext-wrapper/src/masters/masters.service.spec.ts` (fake ERPNext).

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | feature/MST-part3-settings-print, iMac, real ERPNext 16 + India Compliance | **PASS** | `PUT /api/masters/settings` synced `poRequiredForPurchaseInvoice: false`, `soRequiredForSalesInvoice: false`, `supplierBillNoUnique: true`, `gstRoundOffPerComponent: false`, `termsAndConditions`, `msmeUdyamNo`, `lutNo`, and `printBankAccountId` (`SUCCESS`). Uploaded PNGs via `POST /api/masters/settings/print-images/logo` and `.../signature` (`SUCCESS`). Verified in ERPNext: `Buying Settings.po_required = No`, `Selling Settings.so_required = No`, `Accounts Settings.check_supplier_invoice_uniqueness = 1`, `GST Settings.require_supplier_invoice_no = 1`, `GST Settings.round_off_gst_values = 0`, `Terms and Conditions` (`Standard Terms - SKT`), `Company.enable_perpetual_inventory = 0`, `company_logo`, `show_physical_signature = 1`, and `Company Print Options` (`registration_details_for_printing`, `bank_details_for_printing`). `GET /api/masters/readiness` returned `ready: true` across all 9 checks. |

## TC-ITM: Items, variants, attributes, HSN/SAC & GST rates (REQ-ITM-001..011)

Automated: `backend/test/items.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder), `backend/src/items/item-rules.spec.ts`, `erpnext-wrapper/src/items/items.service.spec.ts`.

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | fix/MST-wrapper-master-roles, iMac, real ERPNext 16 + India Compliance | **PASS** | `POST /hsn-catalog/import` safe repeat (`18,687` total, `0` added/updated) + search (`520812`, `620520`, `996511`). Created `Colour` (`RED`/`BLU`), `Size` (`M`/`L`), `Design` (empty → `SUCCESS` with `erpName: null`), numeric `Width` (`44–60` step `2`). Created `FAB-POPLIN-58` (goods, variable `Roll` unit, `trackLots: true`, `520812` @ 5%), `SRV-FREIGHT` (service, `996511` @ 5%), and `SHIRT-CTN` (main item, `620520` price bands `0..2500` @ 5% and `2500.01+` @ 18%). `SHIRT-CTN` initially failed with ERPNext 417 (`Maximum Net Rate cannot be smaller than Minimum Net Rate` because `maxNetRate: null` sent `0`); fixed Wrapper `items.service.ts` to send `999999999` when `minNetRate > 0` and `maxNetRate` is null, then `retry-sync` → `SUCCESS`. Created 4 variants (`SHIRT-CTN-RED-M/L`, `SHIRT-CTN-BLU-M/L`, repeat skipped all 4), added future HSN rate row (`2027-04-01` 18% on `520812` → `FAB-POPLIN-58` re-synced; overlapping band refused `400`), and tested disable/re-enable on `SHIRT-CTN-BLU-L`. Verified in ERPNext: all items `is_stock_item: 0`, `Item Tax` rows and `Item Attribute` docs match. |

## TC-SUP: Suppliers, TDS sections, addresses, contacts & bank accounts (REQ-SUP-001..011)

Automated: `backend/test/suppliers.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder), `backend/src/common/party/party-rules.spec.ts`, `erpnext-wrapper/src/suppliers/suppliers.service.spec.ts`, `erpnext-wrapper/src/parties/party-links.service.spec.ts`.

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | feature/SUP-suppliers, iMac, PostgreSQL 16 + real ERPNext 16 + India Compliance | **PASS** | Automated: 4/4 E2E tests in `suppliers.e2e-spec.ts`, 32/32 backend unit tests, 70/70 wrapper unit tests, 4/4 `api-docs.e2e-spec.ts`. Live ERPNext: `POST /api/tds-sections/import` imported `127` TDS sections (`0` on repeat), set `TDS Payable - SKT`, created registered supplier `SUPP-0001` (`24AAACR5055K1ZD`, PAN `AAACR5055K`, `Benefit or Perquisite - Company`, MSME Small, primary billing + shipping addresses, primary contact) and unregistered reverse-charge supplier `SUPP-0002` (`ABCPK1234F`), added HDFC & ICICI bank accounts with default switch, and tested disable/enable. Verified `Supplier`, `Address`, `Contact`, `Bank Account`, and `Tax Withholding Category` directly in ERPNext. |

## TC-CUS: Customers, credit limits, addresses, contacts & bank accounts (REQ-CUS-001..008)

Automated: `backend/test/customers.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder), `erpnext-wrapper/src/customers/customers.service.spec.ts`.

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | feature/CUS-customers, iMac, PostgreSQL 16 + real ERPNext 16 + India Compliance | **PASS** | Automated: 3/3 E2E tests in `customers.e2e-spec.ts`, 32/32 backend unit tests, 72/72 wrapper unit tests, 4/4 `api-docs.e2e-spec.ts` on both apps. Live ERPNext: created registered customer `CUST-0001` (`24AAACR5055K1ZD`, PAN `AAACR5055K`, credit limit `500000`, primary billing + shipping addresses, primary contact) and unregistered customer `CUST-0002` (`ABCPK1234F`, contact), added HDFC & ICICI bank accounts with default switch, and tested disable/enable. Verified `Customer`, `Address`, `Contact`, and `Bank Account` directly in ERPNext. |

## TC-PUR: Purchase Orders, Receipts, Returns, Stock, Invoices, Debit Notes & Payments (REQ-PUR-001..007)

Automated: `backend/test/purchase.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder), `erpnext-wrapper/src/purchase/purchase.service.spec.ts`.

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | feature/PUR-purchase, iMac, PostgreSQL 16 + real ERPNext 16 + India Compliance | **PASS** | Automated: `purchase.e2e-spec.ts` (1/1 full flow), `erpnext-wrapper` unit tests (74/74), `api-docs.e2e-spec.ts` (4/4 both apps). Live ERPNext: submitted PO (`PO-0007`), PR (`PR-0007`, stock +100), Purchase Return (`PRET-0007`, stock -10 → 90), Purchase Invoice (`PINV-0007` → `PINV-26-00004`, ₹26,250 incl. GST, `update_stock: 0`), Debit Note (`DN-0004` → `PINV-26-00005`, -₹2,625, `is_return: 1`), and Supplier Payment (`PAY-0001` → `ACC-PAY-2026-00001`, ₹23,625). Verified `Purchase Invoice` (`outstanding_amount: 0.0`) and `Payment Entry` directly in ERPNext. |

## TC-SAL: Sales Orders, Delivery Notes, Sales Returns, Invoices, Credit Notes & Payments (REQ-SAL-001..007)

Automated: `backend/test/sales.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder), `erpnext-wrapper/src/sales/sales.service.spec.ts`.

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | feature/SAL-sales, iMac, PostgreSQL 16 + real ERPNext 16 + India Compliance | **PASS** | Automated: `sales.e2e-spec.ts` (1/1 full flow incl. credit limit & insufficient stock checks), `erpnext-wrapper` unit tests (76/76), `api-docs.e2e-spec.ts` (4/4 both apps). Live ERPNext: submitted SO (`SO-0001`), Delivery Note (`DLN-0001`, stock -20), Sales Return (`SRET-0001`, stock +2), Sales Invoice (`SINV-0001` → Draft `SINV-26-00001` → Submitted, ₹8,400 incl. GST, `update_stock: 0`), Credit Note (`CN-0001` → Draft `SINV-26-00002` → Submitted, -₹840, `is_return: 1`), and Customer Payment (`REC-0001` → `ACC-PAY-2026-00003`, ₹7,560). Verified `Sales Invoice` (`outstanding_amount: 0.0`) and `Payment Entry` (`Receive`) directly in ERPNext. |

## TC-RPT & TC-GST: Accounting Reports & GST Summary (REQ-RPT-001..003, REQ-GST-001..002)

Automated: `backend/test/reports.e2e-spec.ts` (real PostgreSQL), `erpnext-wrapper/src/reports/reports.service.spec.ts`.

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-16 | feature/RPT-reports, iMac, PostgreSQL 16 + real ERPNext 16 + India Compliance | **PASS** | Automated: `reports.e2e-spec.ts` (1/1), `erpnext-wrapper` unit tests (77/77), `api-docs.e2e-spec.ts` (4/4 both apps). Live ERPNext: Purchase Register (8 PI, 5 DN), Sales Register (1 SI, 1 CN), Party Outstanding (`₹1,49,625` payable), Stock Summary (`702` Meter), GSTR-1 (`b2b: 1, cdnr: 1, hsn: 1`), GSTR-3B (Outward `₹7,200`, ITC `₹9,375`, Net `-₹9,015`), HSN Summary, Trial Balance (`10` rows), P&L (`12` rows), Balance Sheet (`20` rows), and General Ledger (`45` rows). |
