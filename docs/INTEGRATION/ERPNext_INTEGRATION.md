# ERPNext Integration (ERPNext Wrapper)

**Version:** 0.1 · **Status:** DRAFT (structure follows ADR-001, APPROVED)
**Replaces:** the v1 plan for an `integrations/erpnext` module inside the Main Backend (setup guide §5), now SUPERSEDED.

**What the backend expects from the wrapper, as built:** [WRAPPER_CONTRACT.md](WRAPPER_CONTRACT.md).

## 1. Where integration code lives
Only in the `erpnext-wrapper/` application. The Main Backend contains just a thin `AccountingEngineClient` that calls the Wrapper's standard API (see API_DOCUMENTATION.md).

## 2. Proposed Wrapper internal structure (DRAFT)
```
erpnext-wrapper/src/
├── main.ts
├── config/                 env + validated config, per-tenant site registry loader
├── common/                 response envelope, error codes, correlation-id, idempotency interceptor, service-auth guard, tenant guard
├── erpnext/                low-level ERPNext client (only place that knows ERPNext URLs and auth header)
│   ├── erpnext.client.ts
│   ├── erpnext.auth.ts
│   ├── erpnext.errors.ts   maps ERPNext exceptions → our error codes
│   └── erpnext.types.ts
├── tenancy/                tenant → site/company resolution
├── modules/                one per business resource, each = controller + service + mapper (our DTO ↔ ERPNext doc)
│   ├── customers/  suppliers/  items/  companies/
│   ├── sales-orders/  sales-invoices/  delivery-notes/
│   ├── purchase-orders/  purchase-invoices/  purchase-receipts/
│   ├── payment-entries/  journal-entries/
│   ├── ledgers/  reports/
│   └── health/
└── logging/                redacted structured logging
```
Business modules never call HTTP directly; they use `erpnext.client`.

## 3. ERPNext side (to be verified against v16 during design)
- Auth: per-site API key/secret of a dedicated ERPNext user (`Authorization: token key:secret`). Roles (verified on ERPNext 16 + India Compliance, 2026-12-14): System Manager, Accounts Manager, Stock Manager, Sales Manager, Purchase Manager, Item Manager. With System Manager alone, ERPNext's one-time setup fails with 403 on Accounts Settings. Created by `erpnext/scripts/create-wrapper-user.sh`.
- First-time setup: on a new site the Wrapper runs `frappe.desk.page.setup_wizard.setup_wizard.setup_complete` once, on the first company create (PR #35); the setup status is read from the `Installed Applications` single doc (PR #36).
- CRUD: `/api/resource/<DocType>`; methods: `/api/method/<path>` (e.g. submit, cancel, report run). ERPNext v16 also offers a `/api/v2` style; which one to standardise on is a design-phase check.
- Lifecycle: Draft (docstatus 0) → Submitted (1) → Cancelled (2); amendment creates a new document linked via `amended_from`.
- India Compliance adds GST fields and reports that the mappers must fill and read.

## 4. Mapping table (DRAFT, from the owner's endpoint categories)

| Our resource | ERPNext DocType | Submittable? |
|---|---|---|
| customers | Customer (+ Address, Contact) | No |
| suppliers | Supplier (+ Address, Contact) | No |
| items, item-attributes | Item (non-stock, ADR-017; templates and variants), Item Attribute, GST HSN Code. Built 2026-12-15 (REQ-ITM-010): `PUT /item-attributes/:ref`, `PUT /items/:ref` | No |
| companies | Company | No |
| sales-orders | Sales Order | Yes |
| sales-invoices | Sales Invoice | Yes |
| delivery-notes | Delivery Note | Yes |
| purchase-orders | Purchase Order | Yes |
| purchase-invoices | Purchase Invoice | Yes |
| purchase-receipts | Purchase Receipt | Yes |
| payment-entries | Payment Entry | Yes |
| journal-entries | Journal Entry | Yes |
| ledgers | General Ledger (report / GL Entry, read only) | – |
| reports | Script/query reports (P&L, Balance Sheet, Trial Balance, Cash Flow, GSTR) | – |

Which of these are actually needed depends on module requirements (sales-orders and delivery-notes depend on Q-009 and ADR-002).

## 5. Reliability rules
- Timeouts layered: Main Backend timeout > Wrapper timeout > ERPNext call timeout.
- Retries only for safe transient failures (network errors, 502/503/504, lock timeouts), with backoff.
- **No automatic retry of a create/submit without an idempotency key.**
- Every create/submit/cancel/amend requires `Idempotency-Key`.
- Sync statuses: PENDING, PROCESSING, SUCCESS, FAILED, RETRY_REQUIRED.
- Logs redact credentials, tokens and personal data.
