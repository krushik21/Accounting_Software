# Requirement Register

**Last updated:** 2026-12-16

Tracks every requirement through business approval, development and testing. BRD status and development status are kept separate.

## Module register

| Module code | Module | Status |
|---|---|---|
| AUTH | Authentication | FIRST RELEASE, requirements recorded 2026-12-14 |
| COM | Company management | FIRST RELEASE, requirements approved 2026-12-14 (REQ-COM-001..012) |
| MST | Default masters | FIRST RELEASE, scope approved 2026-12-14 (REQ-MST-001..009) |
| CUS | Customer management | FIRST RELEASE, REQ-CUS-001..008 CODE_COMPLETED & PASSED 2026-12-16 |
| SUP | Supplier management | FIRST RELEASE, REQ-SUP-001..011 CODE_COMPLETED & PASSED 2026-12-16 |
| ITM | Item management | FIRST RELEASE, REQ-ITM-001..010 APPROVED 2026-12-15 |
| SAL | Sales management | FIRST RELEASE, REQ-SAL-001..007 CODE_COMPLETED & PASSED 2026-12-16 |
| PUR | Purchase management | FIRST RELEASE, REQ-PUR-001..007 CODE_COMPLETED & PASSED 2026-12-16 |
| INV | Inventory management | PROPOSED (implied by PR/DN, ASSUMPTION) |
| ACC | Accounting | PROPOSED |
| RPT | Reports | FIRST RELEASE, REQ-RPT-001..003 CODE_COMPLETED & PASSED 2026-12-16 |
| GST | GST compliance & reports | FIRST RELEASE, REQ-GST-001..002 CODE_COMPLETED & PASSED 2026-12-16 |

## Requirement register

| Requirement ID | Module | Description | BRD Status | Development Status | Test Status | Source |
|---|---|---|---|---|---|---|
| REQ-GEN-001 | General | Follow BRD-first workflow: no development without an APPROVED requirement | DRAFT | NOT_STARTED | NOT_APPLICABLE | Owner's master instructions, 2026-12-14 |
| REQ-GEN-002 | General | Technology stack: Next.js, NestJS (Main Backend **and ERPNext Wrapper**), ERPNext v16 (Docker), PostgreSQL, MariaDB | DRAFT (v2) | NOT_STARTED | NOT_APPLICABLE | Owner, 2026-12-14; changed by ADR-001 |
| REQ-GEN-003 | General | First release targets textile businesses; design must allow other industries later without rework | DRAFT | NOT_STARTED | NOT_APPLICABLE | Owner, 2026-12-14 |
| REQ-ARC-001 | Architecture | Next.js communicates only with the Main Backend, never with the Wrapper or ERPNext | DRAFT (v2) | NOT_STARTED | PENDING | Guide §3; ADR-001 |
| REQ-ARC-002 | Architecture | ~~All ERPNext communication goes through one NestJS integration module inside the backend~~ | DEPRECATED | NOT_STARTED | NOT_APPLICABLE | Superseded by REQ-ARC-010 (ADR-001) |
| REQ-ARC-003 | Architecture | Neither NestJS app accesses ERPNext's MariaDB; only supported ERPNext APIs, and only from the Wrapper | DRAFT (v2) | NOT_STARTED | PENDING | Guide §4; ADR-001 |
| REQ-ARC-004 | Architecture | Data ownership across main PostgreSQL, Wrapper store and MariaDB as per DATABASE_DESIGN.md §1 | DRAFT (v2) | NOT_STARTED | PENDING | Guide §4; ADR-001 |
| REQ-ARC-005 | Architecture | Main Backend stores the engine-neutral external reference and application status of every synced record; Wrapper stores technical operation status | DRAFT (v2) | NOT_STARTED | PENDING | Guide §3, §5; ADR-001 |
| REQ-ARC-006 | Architecture | Wrapper enforces timeouts, safe retries, idempotent create/submit/cancel/amend, redacted logs | DRAFT (v2) | NOT_STARTED | PENDING | Guide §5; ADR-001 |
| REQ-ARC-007 | Architecture | Never mix accounting between businesses; Wrapper owns the explicit tenant → ERPNext site/company mapping | DRAFT (v2) | NOT_STARTED | PENDING | Guide §7; ADR-001 |
| REQ-ARC-008 | Architecture | Accounting calculations (incl. GST) are done by ERPNext; neither NestJS app re-implements them | DRAFT (v2) | NOT_STARTED | PENDING | Guide §2C, §15; ADR-001 |
| REQ-ARC-009 | Architecture | Three independently maintainable and deployable apps (frontend, backend, erpnext-wrapper); each a modular, layered TypeScript app; no microservices beyond these | DRAFT (v2) | NOT_STARTED | PENDING | Guide §9; ADR-001 |
| REQ-ARC-010 | Architecture | ERPNext Wrapper is a separate, independent NestJS app and the only component that communicates with ERPNext | APPROVED | NOT_STARTED | PENDING | ADR-001, owner 2026-12-14 |
| REQ-ARC-011 | Architecture | Main Backend is independent of ERPNext: no ERPNext URLs, credentials, DocTypes or payload formats; uses business-level contracts | DRAFT | NOT_STARTED | PENDING | Change request §2, §7 |
| REQ-ARC-012 | Architecture | Wrapper contains no business rules and no accounting logic | DRAFT | NOT_STARTED | PENDING | Change request §1D |
| REQ-API-001 | Wrapper API | Versioned REST API with standard request/response/error formats, validation, pagination/filtering, correlation ids, tenant id, idempotency keys | DRAFT | NOT_STARTED | PENDING | Change request §5 |
| REQ-API-003 | API docs | Every API endpoint, in every module and both apps, documents in Swagger its success response (status, description, example body) and every error it can really return (status, description, example), all errors in one shared error format; a test fails the build when an endpoint lacks this | APPROVED | CODE_COMPLETED | PASSED (api-docs e2e tests, both apps) | Owner 2026-12-15 |
| REQ-API-002 | Wrapper API | Wrapper endpoints are added only when an approved module requirement needs them | DRAFT | NOT_STARTED | NOT_APPLICABLE | Change request §5 |
| REQ-ARC-013 | Architecture | Wrapper has its own small database (separate schema/DB) for tenant registry, idempotency and operation status; no master data copied | APPROVED | NOT_STARTED | PENDING | ADR-011, owner 2026-12-14 |
| REQ-ARC-014 | Architecture | Master data reaches accounting through a transactional outbox + background worker: saved at once, synced in the background with statuses PENDING/PROCESSING/SUCCESS/RETRY_REQUIRED/FAILED, automatic retries with backoff, idempotency, admin retry (ADR-007) | APPROVED | CODE_COMPLETED | TESTING | Owner 2026-12-14 |
| REQ-ARC-015 | Architecture | ERPNext is the accounting engine only: orders, receipts, delivery notes, the goods side of returns and all stock live in our app; only purchase/sales invoices, credit/debit notes and payments go to ERPNext (ADR-017) | APPROVED | NOT_STARTED | PENDING | Owner 2026-12-14 |
| REQ-SEC-001 | Security | Main Backend: user authentication, RBAC, input validation, rate limiting, secure password hashing, audit log, secrets only in env | DRAFT (v2) | NOT_STARTED | PENDING | Guide §10; scoped to Main Backend by ADR-001 |
| REQ-SEC-002 | Security | Wrapper: internal-only, service-to-service auth, independent tenant/site/company authorisation, rate limits, timeouts, audit logs, secure errors; ERPNext credentials held only by Wrapper | DRAFT | NOT_STARTED | PENDING | Change request §6 |
| REQ-INF-001 | Infrastructure | ERPNext v16 + India Compliance installed **fresh** via frappe_docker; old setup removed without backup (owner choice) after owner confirms the deletion list; Docker config kept separate from Wrapper | DRAFT (v3) | NOT_STARTED | PENDING | Guide §6; ADR-001; owner 2026-12-14 (fresh start) |
| REQ-INF-002 | Infrastructure | ERPNext v16 includes the India Compliance app for Indian GST | APPROVED | NOT_STARTED | PENDING | Owner 2026-12-14 (ADR-005, was ADR-004) |
| REQ-COM-001 | Company | Admin creates the company via our API; saved at once, set up in ERPNext in the background (outbox, REQ-ARC-014) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-14) | Owner decision cards 2026-12-14 |
| REQ-COM-002 | Company | Several companies; after sign-in the admin picks one (or adds one) and works inside it; data never mixes between companies | APPROVED (changed 2026-12-21 from "exactly one") | CODE_COMPLETED | Automated tests pass; not yet tried on real ERPNext with two companies | Owner 2026-12-21 |
| REQ-COM-003 | Company | GSTIN required; format, check digit and state code checked; PAN taken from GSTIN | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-14) | Owner decision cards 2026-12-14 |
| REQ-COM-004 | Company | ERPNext: INR, standard India chart of accounts, April–March financial year, default warehouses | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-14) | Owner decision cards 2026-12-14 |
| REQ-COM-005 | Company | Books start fresh from a chosen date; no opening balances | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-14) | Owner decision cards 2026-12-14 |
| REQ-COM-006 | Company | After setup only address, phone, email change; saved at once and synced to ERPNext in the background; other fields locked | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-14 |
| REQ-COM-007 | Company | Temporary accounting failures retried automatically with backoff; permanent ones (or retries used up) FAILED with reason; admin can retry; never duplicated | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-14) | Owner decision cards 2026-12-14 |
| REQ-COM-008 | Company | Every company has its own ERPNext site, so items, units, customers, suppliers, banks and TDS categories are never shared between companies | APPROVED | CODE_COMPLETED | Automated tests pass; not yet tried on a real second site | Owner 2026-12-22 |
| REQ-COM-009 | Company | The company's ERPNext address, site name, API key and secret are asked once, on the connection page (see REQ-COM-013); "Test connection" shows plain pass/fail checks (address, key, permission, ERPNext 16 + India Compliance, site free); the key is not kept unless every check passes | APPROVED | CODE_COMPLETED | Automated tests pass | Owner 2026-12-22 |
| REQ-COM-010 | Company | The key and secret are kept only by the accounting service, encrypted; never in the main database, sync queue, logs or API answers (only the last 4 characters are shown) | APPROVED | CODE_COMPLETED | Automated tests pass | Owner 2026-12-22 |
| REQ-COM-011 | Company | The admin can change a company's key later (same address and site only); anything that was waiting on the old key is retried | APPROVED | CODE_COMPLETED | Automated tests pass | Owner 2026-12-22 |
| REQ-COM-012 | Company | Companies made before this change keep using the shared default site until they are moved (separate step); a new company can never use the shared site | APPROVED | CODE_COMPLETED | Automated tests pass | Owner 2026-12-22 |
| REQ-COM-017 | Company | Where the server has the site helper, one button on the connection page creates the company's ERPNext site, connects it and starts setup, with progress and "Try Again". The API key goes from the ERPNext server to the accounting service only; it is never sent to the app or the browser. The helper gives a site's key only to the company it created that site for, and can do nothing but create sites and make those keys. Pasting a key stays available | APPROVED | CODE_COMPLETED | Automated tests pass; helper tried once on a real ERPNext server; the button not yet tried in a browser | Owner 2026-12-23 |
| REQ-COM-013 | Company | A company is saved first with its details and its ERPNext site name ("Waiting for ERPNext connection") and connected afterwards: a connection page has the ERPNext address, the key and secret (made and printed when the site is created, because a new site cannot show ERPNext's own key page before its setup) and Test connection. ERPNext setup starts only when the key is saved. The company list shows Finish setup / View progress / Fix setup for a company that is not ready, and a progress screen says what is being set up and why it failed, in plain words | APPROVED | CODE_COMPLETED | Automated tests pass; not yet tried in a browser | Owner 2026-12-22 |
| REQ-COM-014 | Company | An admin can delete a company, but only while nothing is saved in it (no items, parties, documents, stock or other records); the company name must be typed to confirm; the company's own sync jobs and its saved key are removed; its ERPNext site is never touched | APPROVED | CODE_COMPLETED | Automated tests pass | Owner 2026-12-22 |
| REQ-COM-015 | Company | After the books are ready an optional "Finish business setup" step offers a bank account, payment terms (Net 30 filled in) and the default customer group and territory (the usual ones chosen); ERPNext's standard groups, territories and units are copied in when it opens; every part can stay empty and "Skip for now" goes to the dashboard | APPROVED | CODE_COMPLETED | Automated tests pass; not yet tried in a browser | Owner 2026-12-22 |
| REQ-COM-016 | Company | The company card at the bottom of the sidebar opens a Settings panel with Change company, Log out and Delete company; the panel and the delete box are closed whenever the person leaves the page | APPROVED | CODE_COMPLETED | Automated tests pass; not yet tried in a browser | Owner 2026-12-22 |
| REQ-MST-001 | Default masters | Read-only readiness check of what must exist before transactions | APPROVED | COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision card 2026-12-14 |
| REQ-MST-002 | Default masters | Company bank accounts (bank, account no, IFSC, own ledger, one default) | APPROVED | COMPLETED | PENDING | Owner decision card 2026-12-14 |
| REQ-MST-003 | Default masters | Payment modes Cash, Bank Transfer, Cheque, UPI linked to ledgers | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision card 2026-12-14 |
| REQ-MST-004 | Default masters | Payment terms templates with a default | APPROVED | COMPLETED | PASSED (iMac, real ERPNext, 2026-12-15) | Owner decision card 2026-12-14 |
| REQ-MST-005 | Default masters | Groups, territories, units (add Roll, Piece), warehouses, sales defaults | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision card 2026-12-14 |
| REQ-MST-006 | Default masters | Business rules: PO before PI, SO before SI, unique supplier bill no, negative stock (choices Q-021..Q-024) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision card 2026-12-14 |
| REQ-MST-007 | Default masters | Optional standard terms and conditions | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision card 2026-12-14 |
| REQ-MST-008 | Default masters | Invoice print details: logo, signature, bank details, registrations | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Docs check; owner decision card 2026-12-14 |
| REQ-MST-009 | Default masters | TDS/TCS: tax withholding categories and ledger, assigned to parties (if applicable, Q-026) | APPROVED | NOT_STARTED | PENDING | Docs check; owner decision card 2026-12-14 |
| REQ-CUS-001 | Customer | Customers: auto-code (CUST-XXXX), name, type, group, territory, GST category, GSTIN, PAN | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-002 | Customer | Customer addresses: main billing + extra billing/shipping (shared rule) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-003 | Customer | Customer contacts (shared rule) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-004 | Customer | Customer bank accounts, one or more, one default | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-005 | Customer | Payment terms per customer (empty = company default) + optional credit limit | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-006 | Customer | Edit and disable rules (shared) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-007 | Customer | Search and filter customers | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
| REQ-CUS-008 | Customer | Sync customers, credit limits, and bank accounts to ERPNext (outbox) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-16 |
<!-- superseded: REQ-CUS-001 | Customer | Create and maintain customers | DRAFT | NOT_STARTED | PENDING | Owner 2026-12-14 -->
| REQ-SUP-001 | Supplier | Suppliers: code, name, type, group, GST category, GSTIN, PAN | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-002 | Supplier | Supplier addresses: main billing + extra billing/shipping (shared rule) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-003 | Supplier | Supplier contacts (shared rule) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-004 | Supplier | Supplier bank accounts, one or more, one default | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-005 | Supplier | Payment terms per supplier, empty = company default | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-006 | Supplier | TDS section per supplier (PAN required) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-007 | Supplier | TDS sections list imported from ERPNext + TDS payable ledger (REQ-MST-009 TDS part) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-008 | Supplier | Reverse charge switch per supplier | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-009 | Supplier | MSME type + Udyam number | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-010 | Supplier | Edit and disable rules (shared) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
| REQ-SUP-011 | Supplier | Sync suppliers and bank accounts to ERPNext (outbox) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15 09:17-09:22 UTC; approved 09:29 UTC |
<!-- superseded: REQ-SUP-001 | Supplier | Create and maintain suppliers | DRAFT | NOT_STARTED | PENDING | Owner 2026-12-14 (2026-12-14 one-line DRAFT, replaced 2026-12-15) -->
| REQ-ITM-001 | Item | Goods items: code (typed), name, group, stock unit, HSN, buy/sell | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-002 | Item | Service (charge) items with SAC, no stock | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-003 | Item | Variant options with values and short forms; Colour, Size, Design preset; numeric ranges | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-004 | Item | Main items and variants (generated codes, only variants on bills) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-005 | Item | One stock unit + extra units, fixed or varying conversion (rolls) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-006 | Item | HSN/SAC codes with dated GST rate rows, price bands and treatment; items take GST from HSN | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-007 | Item | One standard selling and buying rate, before GST, our app only | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-008 | Item | Lot tracking switch per item | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-009 | Item | Edit and disable rules: key fields lock once used | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-ITM-011 | Item | Shared HSN/SAC list imported from ERPNext; HSN codes picked from it (rates stay ours) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision card 2026-12-15 06:23 UTC |
| REQ-ITM-010 | Item | Sync items and options to ERPNext as non-stock items (outbox, status, retry) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner decision cards 2026-12-15; approved 06:05 UTC |
| REQ-PUR-001 | Purchase | Purchase Order (`PO-XXXX`), in our app only (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-PUR-002 | Purchase | Purchase Receipt (`PR-XXXX`), goods received & stock in our app only (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-PUR-003 | Purchase | Purchase Return (`PRET-XXXX`), goods returned against PR, stock reduced in our app only (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-PUR-004 | Purchase | Purchase Invoice (`PINV-XXXX`, supplier bill with GST & TDS): our DB and ERPNext (`update_stock: 0`, ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-PUR-005 | Purchase | Debit Note (`DN-XXXX`, financial return against PI): our DB and ERPNext (`is_return: 1`, ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-PUR-006 | Purchase | Payment to supplier (`PAY-XXXX`): our DB and ERPNext `Payment Entry` (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-PUR-007 | Purchase | Local stock balance & outbox retry-sync for Purchase Invoices, Debit Notes, and Payments | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SUB-001 | Subcontracting (Phase 2) | Outsourced job work (Subcontracting Order, Send to Subcontractor, Subcontracting Receipt, Service PI & returns) | DRAFT | NOT_STARTED | PENDING | Deferred to Phase 2 (Owner 2026-12-16) |
| REQ-SUB-002 | Subcontracting (Phase 2) | Inward job work (Subcontracting Inward Order, Customer-owned warehouse, Work Order/Manufacture, Service SI & returns) | DRAFT | NOT_STARTED | PENDING | Deferred to Phase 2 (Owner 2026-12-16) |
| REQ-SAL-001 | Sales | Sales Order (`SO-XXXX`), in our app only (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SAL-002 | Sales | Delivery Note (`DLN-XXXX`), goods sent & stock deducted in our app only (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SAL-003 | Sales | Sales Return (`SRET-XXXX`), goods returned against DLN, stock added back in our app only (ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SAL-004 | Sales | Sales Invoice (`SINV-XXXX`, GST & Credit Limit): Draft in ERPNext (`docstatus: 0`), Submit (`docstatus: 1`, `update_stock: 0`, ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SAL-005 | Sales | Credit Note (`CN-XXXX`, financial return against SI): Draft in ERPNext (`is_return: 1`), Submit (`docstatus: 1`, ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SAL-006 | Sales | Payment received from customer (`REC-XXXX`): our DB and ERPNext `Payment Entry` (`Receive`, ADR-017) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-SAL-007 | Sales | Local stock balance & outbox retry-sync for Sales Invoices, Credit Notes, and Customer Payments | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-GST-001 | GST | GSTR-1 outward supplies (B2B, B2C, CDNR) & HSN summary | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-GST-002 | GST | GSTR-3B summary (Output GST, Input ITC, Reverse Charge, Net Payable) | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-RPT-001 | Reports | Purchase & Sales Registers from posted invoices and notes | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-RPT-002 | Reports | Party Outstanding (Payables/Receivables) & Local Stock Summary | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-RPT-003 | Reports | Trial Balance, Profit & Loss, Balance Sheet, and General Ledger from ERPNext | APPROVED | CODE_COMPLETED | PASSED (iMac, real ERPNext, 2026-12-16) | Owner 2026-12-16 |
| REQ-INF-003 | Infrastructure | One monorepo with frontend/, backend/, erpnext-wrapper/, erpnext/ (ERPNext v16 + India Compliance), docs/ | APPROVED | NOT_STARTED | PENDING | Owner 2026-12-14 (ADR-008) |
| REQ-INF-005 | Infrastructure | Yarn is the package manager for frontend, backend and erpnext-wrapper (one lockfile per app) | APPROVED | NOT_STARTED | NOT_APPLICABLE | Owner 2026-12-14 |
| REQ-INF-004 | Infrastructure | Standard GitHub process: ticket per requirement, branch + PR per ticket, owner review, CI per app | APPROVED | NOT_STARTED | PENDING | Owner 2026-12-14; detail in PROJECT_SETUP_PLAN.md |
| REQ-GEN-004 | General | Backend first: Main Backend and Wrapper built and tested with Swagger UI before any frontend work; frontend starts only after all backend testing is complete | APPROVED | NOT_STARTED | NOT_APPLICABLE | Owner 2026-12-14 |
| REQ-INF-006 | Infrastructure | Prisma is the database library for backend and erpnext-wrapper (ADR-006) | APPROVED | NOT_STARTED | NOT_APPLICABLE | Owner 2026-12-14 |
| REQ-SEC-003 | Security | Main Backend → Wrapper calls carry a ≤5-minute Ed25519-signed JWT (iss, aud, exp, iat, jti, tid, uid); Wrapper verifies with the caller's public key (ADR-012) | APPROVED | IN_PROGRESS | PENDING | Owner 2026-12-14 |
| REQ-AUTH-001 | Authentication | Admin logs in to the Main Backend with email + password; users in PostgreSQL (not ERPNext, not Wrapper) | APPROVED | COMPLETED | PASSED | Owner decision cards 2026-12-14 |
| REQ-AUTH-002 | Authentication | Admins only in first release; role field kept for later staff roles | APPROVED | COMPLETED | PASSED | Owner decision cards 2026-12-14 |
| REQ-AUTH-003 | Authentication | 15-minute access token + refresh up to 7 days; logout/disable revokes at once | APPROVED | COMPLETED | PASSED | Owner decision cards 2026-12-14 |
| REQ-AUTH-004 | Authentication | First admin created by a server setup command; no public sign-up | APPROVED | COMPLETED | PASSED | Owner decision cards 2026-12-14 |
| REQ-AUTH-005 | Authentication | Admin can create, disable, re-enable other admins via API (not self, not last admin) | APPROVED | COMPLETED | PASSED | Owner decision cards 2026-12-14 |
| REQ-AUTH-006 | Authentication | DEPRECATED: audit table dropped by owner; logins, logouts and admin changes go to the application log only | DEPRECATED | NOT_STARTED | PENDING | Owner 2026-12-14 |
| REQ-AUTH-007 | Authentication | Forgotten password reset | NOT NEEDED | NOT_STARTED | NOT_APPLICABLE | Owner 2026-12-21: not needed |
| REQ-AUTH-008 | Authentication | After 5 wrong passwords the account is locked for 15 minutes; another admin can unlock it | APPROVED (defaults chosen by Claude 2026-12-21, owner to confirm numbers) | CODE_COMPLETED | Automated tests pass | Q-020 |
| REQ-DOC-001 | Documents | Delete a draft: invoice/credit/debit note (accounting's draft removed first) and order/receipt/delivery/return (our system only); row kept as DELETED and hidden, number not reused | APPROVED | CODE_COMPLETED | Automated tests (sales + purchase invoice, sales order, delivery note, purchase order); credit/debit note, receipts, returns and the wrapper route not tested on their own | Owner 2026-12-21 |

## Requirement change history

| Date | Requirement | Old | New | Reason | Approval |
|---|---|---|---|---|---|
| 2026-12-14 | REQ-PUR-001 | Purchase Order | Purchase Order, in our app only (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-PUR-002 | Purchase Receipt (goods received against PO) | Purchase Receipt (goods received; stock in our app), our app only (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-PUR-003 | Purchase Invoice (supplier bill) | Purchase Invoice (supplier bill): our DB and ERPNext, no stock update in ERPNext (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-PUR-004 | Payment to supplier | Payment to supplier: our DB and ERPNext (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-SAL-001 | Sales Order | Sales Order, in our app only (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-SAL-002 | Delivery Note (goods sent against SO) | Delivery Note (goods sent; stock in our app), our app only (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-SAL-003 | Sales Invoice | Sales Invoice: our DB and ERPNext, no stock update in ERPNext (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-SAL-004 | Payment received from customer | Payment received from customer: our DB and ERPNext (ADR-017) | ADR-017: ERPNext is accounting-only | Owner (own words, 13:10/13:11 UTC) |
| 2026-12-14 | REQ-ARC-002 | All ERPNext communication through one integration module inside NestJS | DEPRECATED, replaced by REQ-ARC-010 | ADR-001 | Owner (ADR-001) |
| 2026-12-14 | REQ-ARC-001 | Next.js only talks to NestJS | Next.js only talks to the Main Backend (not Wrapper, not ERPNext) | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-003 | No MariaDB access from NestJS | No MariaDB access from either NestJS app; ERPNext APIs only from Wrapper | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-004 | Split PostgreSQL / ERPNext | Three stores: main PostgreSQL, Wrapper store (ADR-011), MariaDB | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-005 | Store ERPNext document name and sync status (in backend) | Main Backend stores engine-neutral reference + business status; Wrapper stores technical status | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-006 | Integration resilience in backend module | Resilience owned by Wrapper | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-007 | App company ↔ ERPNext mapping (owner unspecified) | Mapping owned by Wrapper | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-008 | Not re-implemented in NestJS | Not re-implemented in either NestJS app | ADR-001 | Pending review |
| 2026-12-14 | REQ-ARC-009 | One modular monolith | Three independently deployable apps, each modular | ADR-001 | Pending review |
| 2026-12-14 | REQ-GEN-002 | One NestJS backend | Two NestJS apps | ADR-001 | Pending review |
| 2026-12-14 | REQ-SEC-001 | All security in NestJS | Scoped to Main Backend; Wrapper security in REQ-SEC-002 | ADR-001 | Pending review |
| 2026-12-14 | REQ-INF-001 | ERPNext via frappe_docker | + Docker config separate from Wrapper code | ADR-001 | Pending review |

"DRAFT (v2)" = text changed by ADR-001; previous wording is in the change history above.

Module requirements above are one-line placeholders for the owner's stated first-release flow. Their details (fields, rules, accounting/GST/stock impact) are written module by module, in the owner's order, and each stays DRAFT until approved.

Note: REQ-GEN-001 and REQ-GEN-002 restate what the owner already said; they stay DRAFT until the owner marks them APPROVED.
| 2026-12-14 | REQ-INF-001 | Preserve existing frappe_docker services, sites and volumes | Fresh start: remove old setup (no backup, owner choice) after owner confirms the deletion list; install ERPNext v16 + India Compliance new | Owner wants a clean start | Owner 2026-12-14 |
| 2026-12-14 | Build order | Company setup first | Authentication (admin login) first, then company setup | Company setup needs a logged-in admin | Owner 2026-12-14 |
| 2026-12-14 | REQ-GEN-004 (new) | Frontend scaffolded in Phase 0; E2E check via frontend | Backend first, Postman testing; frontend deferred | Owner preference | Owner 2026-12-14 |
| 2026-12-14 | REQ-GEN-004 | API testing with Postman collections | API testing with Swagger UI (OpenAPI) built into backend and Wrapper | Owner preference | Owner 2026-12-14 |
| 2026-12-14 | REQ-AUTH-001 | DRAFT: admin login with users, roles, permissions tables | APPROVED: admin login, email + password, PostgreSQL only; split into REQ-AUTH-001..008 | Owner answered AUTH questions | Owner decision cards |
| 2026-12-14 | REQ-AUTH-006 | APPROVED: audit log of logins, logouts and admin changes (table) | DEPRECATED: no audit table; events in the application log only | Owner: "audit_events not needed" | Owner 2026-12-14 |
| 2026-12-14 | REQ-AUTH-004/005 (design detail) | Admin password at least 12 characters | At least 8 characters | Owner asked for shorter passwords | Owner message 2026-12-14 |
| 2026-12-14 | REQ-COM-001 | DRAFT one-line: company setup | APPROVED, split into REQ-COM-001..007 | Owner answered COM questions | Owner decision cards |
| 2026-12-14 | REQ-COM-001 | Backend saves the company, then calls the Wrapper in the same request | Saved at once; accounting setup by the background sync worker | Owner: production standard (outbox) | Owner 2026-12-14 |
| 2026-12-14 | REQ-COM-006 | Contact change sent to ERPNext first, then saved | Saved at once; synced in the background | Owner: production standard (outbox) | Owner 2026-12-14 |
| 2026-12-14 | REQ-COM-007 | FAILED status + manual retry | Automatic retries with backoff (RETRY_REQUIRED), FAILED only when permanent or retries used up; admin retry | Owner: production standard (outbox) | Owner 2026-12-14 |
| 2026-12-21 | REQ-DOC-001 | Delete a draft invoice or note (accounting's draft removed, ours kept as DELETED) | Owner request |
