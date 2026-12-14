# Technical Architecture

**Version:** 2.0 (Architecture 1: Separate NestJS ERPNext Wrapper)
**Status:** Core decision APPROVED by project owner (ADR-001, 2026-12-14). The detailed design below is DRAFT, waiting for owner review.
**Supersedes:** v1 (single NestJS backend with an internal ERPNext module), kept in [history/ARCHITECTURE_v1_SUPERSEDED.md](history/ARCHITECTURE_v1_SUPERSEDED.md).
**Related:** [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) · [../DATABASE/DATABASE_DESIGN.md](../DATABASE/DATABASE_DESIGN.md) · [../INTEGRATION/ERPNext_INTEGRATION.md](../INTEGRATION/ERPNext_INTEGRATION.md) · [../API/API_DOCUMENTATION.md](../API/API_DOCUMENTATION.md) · [../DEVELOPMENT/DEVELOPMENT_SETUP.md](../DEVELOPMENT/DEVELOPMENT_SETUP.md)

Labels: **CONFIRMED** = stated by owner. **PROPOSED** = our recommendation, needs approval. **PENDING** = open decision (see ADR id).

---

## 1. Architecture diagram

```
  ┌─────────────┐
  │   Browser   │
  └──────┬──────┘
         │ HTTPS
  ═══════╪══════════════════════════ public edge (reverse proxy) ═══════
         ▼
  ┌─────────────────────┐
  │ Next.js frontend    │  :3000   UI only, no secrets
  └──────┬──────────────┘
         │ REST  (user session / token)
         ▼
  ┌─────────────────────┐        ┌───────────────────────────┐
  │ Main Backend        │───────▶│ PostgreSQL (main app DB)  │
  │ NestJS  :3001       │        └───────────────────────────┘
  └──────┬──────────────┘
         │ internal REST /api/v1
         │ service auth · X-Tenant-Id · X-Correlation-Id · Idempotency-Key
  ═══════╪══════════════════════════ internal network only ═════════════
         ▼
  ┌─────────────────────┐        ┌───────────────────────────┐
  │ ERPNext Wrapper     │───────▶│ Wrapper DB (ADR-011:       │
  │ NestJS  :3002 (prop)│        │ small separate schema)     │
  └──────┬──────────────┘        └───────────────────────────┘
         │ ERPNext REST + whitelisted methods (API key per site)
         ▼
  ┌──────────────────────────────────────────┐     ┌──────────────────┐
  │ ERPNext v16 + India Compliance (Docker)  │────▶│ MariaDB          │
  │ sites: one or many (ADR-004)  :8080      │     │ (ERPNext only)   │
  └──────────────────────────────────────────┘     └──────────────────┘
```

Simplified chain (CONFIRMED): **Next.js → Main Backend (NestJS) → ERPNext Wrapper (NestJS) → ERPNext.** No component skips a hop.

## 2. Responsibilities and boundaries

### 2.1 Next.js frontend (CONFIRMED)
UI, dashboard, screens for customers, suppliers, items, sales, purchases, accounting and reports; form-level validation; talks **only** to the Main Backend through one central API client. Holds no secrets. Never knows the Wrapper or ERPNext exists.

### 2.2 Main Backend, NestJS (CONFIRMED)
Owns the **business**: authentication, users, roles and permissions, companies, customers, suppliers, items and other masters, sales and purchase workflows, business validations and rules, application transaction status, PostgreSQL.

Boundary rules:
- Never calls ERPNext. Never knows ERPNext URLs, API keys, DocType names, field names or payload shapes.
- Talks to the Wrapper through a single `AccountingEngineClient` module that speaks our own standard contract (see API_DOCUMENTATION.md). Business modules call that client, never raw HTTP.
- Stores the Wrapper's returned **external reference** for each record and its own business status. (PROPOSED: name the mapping table generically, e.g. `accounting_references`, so it does not depend on ERPNext. See §6.)
- Decides **whether** something should be posted to accounting; the Wrapper decides **how**.

### 2.3 ERPNext Wrapper, NestJS (CONFIRMED as separate app)
Owns the **translation to ERPNext**: ERPNext authentication and credentials, endpoint management, payload transformation both ways, create / read / update / submit / cancel / amend, mapping ERPNext validation errors to our error codes, standard responses, pagination and filtering, bulk operations, report retrieval, master-data sync, tenant → ERPNext site/company resolution, ERPNext configuration, integration logs, retries and idempotency.

Boundary rules:
- Contains **no business rules** (those belong to the Main Backend) and **no accounting logic** (that belongs to ERPNext). It translates and protects.
- Does not keep a copy of customers, items etc. It only keeps what it needs to operate (see DATABASE_DESIGN.md §3).
- Independently checks that the caller is an authorised service and that the requested tenant exists, is active and maps to a site/company (see §7).
- Exposes its own versioned REST API (`/api/v1/...`).

### 2.4 ERPNext v16 + India Compliance (CONFIRMED)
Accounting engine: chart of accounts, general ledger, journal entries, sales and purchase invoices, payment entries, stock ledger, GST calculations and reports (via India Compliance, ADR-005), P&L, balance sheet, trial balance, cash flow. Runs in the existing frappe_docker setup. Its MariaDB is never accessed by either NestJS app.

### 2.5 Who does what: one-line test

| Question | Answered by |
|---|---|
| Is this user allowed to create this invoice? | Main Backend |
| Is the invoice valid for our business (credit limit, required fields, workflow state)? | Main Backend |
| Which ERPNext site, company, DocType and fields does this become? | Wrapper |
| What are the tax amounts and ledger entries? | ERPNext |
| Did it succeed, and what is its reference? | Wrapper returns → Main Backend stores |

## 3. Communication flows

### 3.1 Create a Sales Invoice (CONFIRMED by owner, annotated)

| # | Step | Component | Notes |
|---|---|---|---|
| 1 | User fills invoice | Next.js | |
| 2 | POST invoice | Next.js → Main Backend | user token |
| 3 | Validate request and business rules | Main Backend | permissions, workflow state |
| 4 | Check customer and item references exist (synced) | Main Backend | if missing, sync first (3.3) |
| 5 | Save invoice locally with status `POSTING`, generate **idempotency key** | Main Backend | PROPOSED: key = our invoice id + version |
| 6 | POST standard request | Main Backend → Wrapper | headers: service auth, `X-Tenant-Id`, `X-Correlation-Id`, `Idempotency-Key` |
| 7 | Resolve site + company for tenant | Wrapper | |
| 8 | Check idempotency key; if already done, return previous result | Wrapper | prevents duplicate invoices on retry |
| 9 | Transform to ERPNext payload, create and submit | Wrapper → ERPNext | |
| 10 | ERPNext validates, calculates GST, posts ledger | ERPNext | |
| 11 | Transform response or error to standard format | Wrapper | |
| 12 | Return result | Wrapper → Main Backend | |
| 13 | Store external reference and set status `POSTED` or `POSTING_FAILED` | Main Backend | |
| 14 | Return to user | Main Backend → Next.js | |

**Failure in the middle** (e.g. timeout after step 9): the Main Backend cannot know whether ERPNext created the invoice. It retries with the **same** idempotency key; the Wrapper either returns the existing document or creates it once. This is why the key must be created in step 5 and stored before the call.

### 3.2 Cancel / amend a posted document (DRAFT)
ERPNext does not allow editing a submitted document. "Edit" of a posted invoice = cancel + amend (a new linked document). The Main Backend asks for `cancel` or `amend` on our standard API; the Wrapper performs the ERPNext steps. The business rule for *who may* cancel is pending (ADR-010, business question).

### 3.3 Master-data sync (company, customer, supplier, item) (DECIDED, ADR-007)
```
Admin → Main Backend: save record + sync_jobs row (one transaction) → 200/201 at once (syncStatus PENDING)
Sync worker (background, Main Backend) → Wrapper → ERPNext
  success → job SUCCESS, record SUCCESS
  ERPNext down → RETRY_REQUIRED, automatic retry with backoff
  rejected / retries used up → FAILED, admin retries via /api/sync-jobs
```

### 3.4 Reports (DRAFT)
Next.js → Main Backend (checks the user may see the report) → Wrapper `/reports/{reportCode}` → ERPNext report → Wrapper returns a standard tabular format → Main Backend → Next.js.

## 4. Data ownership summary
Detailed in [DATABASE_DESIGN.md](../DATABASE/DATABASE_DESIGN.md).

| Data | Owner | Store |
|---|---|---|
| Users, roles, permissions, sessions | Main Backend | PostgreSQL (main) |
| Companies (business view), customers, suppliers, items, masters | Main Backend | PostgreSQL (main) |
| Sales/purchase workflow documents and app status | Main Backend | PostgreSQL (main) |
| External accounting references (our id ↔ ERPNext name) | Main Backend | PostgreSQL (main) |
| Tenant → ERPNext site/company registry, ERPNext credentials reference | Wrapper | Wrapper DB (ADR-011, approved) |
| Idempotency records, integration logs | Wrapper | Wrapper DB (ADR-011, approved) |
| Ledgers, vouchers, GST, stock ledger, financial reports | ERPNext | MariaDB |

## 5. Project folder structure (owner's proposal; monorepo PENDING confirmation, ADR-008)

```
accounting-software/
├── frontend/            Next.js app (independently deployable)
├── backend/             Main NestJS app (independently deployable)
├── erpnext-wrapper/     ERPNext Wrapper NestJS app (independently deployable)
├── erpnext/             frappe_docker config, custom image definition (ERPNext v16 + India Compliance)
├── docs/
│   ├── BRD/
│   ├── ARCHITECTURE/
│   ├── DATABASE/
│   ├── API/
│   ├── INTEGRATION/
│   ├── DEVELOPMENT/     (setup guide and development log, kept from the earlier structure)
│   └── TESTING/
└── README.md
```
Open point (ADR-013): how the Main Backend and the Wrapper share the API contract types without coupling their code. PROPOSED: the Wrapper publishes an OpenAPI spec and the Main Backend generates its client from it; no shared runtime code.

## 6. ERPNext replacement strategy

What the Wrapper makes cheap to replace: ERPNext URLs, auth, DocType names, field names, payload shapes, naming series, error formats, site/company structure. The Main Backend sees only our contract.

What would still change if ERPNext were replaced (unavoidable, stated honestly):
- **Contract semantics** tied to ERPNext's document lifecycle (draft → submit → cancel → amend). Another engine may not have "amend", so contract operations may need to change.
- **India Compliance features** (GST fields, GSTR reports, e-invoice) would need an equivalent in the new engine; report formats would change.
- **Historical data**: all past ledgers live in MariaDB and must be migrated; stored external references would all change.
- **Report catalogue**: report codes and columns depend on what the engine offers.
- **Capabilities ERPNext has that a replacement may lack** (e.g. stock ledger valuation) would need new design.

To keep the cost low: business-level contract names (e.g. `sales-invoices`, not `Sales Invoice` DocType), our own error codes, generic `accounting_references` table, versioned API, and no ERPNext field names leaking into the Main Backend.

## 7. Security architecture (DRAFT; mechanisms PENDING ADR-012)

| Layer | Control |
|---|---|
| Browser ↔ Next.js | HTTPS, secure HTTP-only session cookie or token (ADR-009) |
| Next.js ↔ Main Backend | User authentication, RBAC, input validation, rate limiting, audit log |
| Main Backend ↔ Wrapper | Internal network only (Wrapper has no public port). Service-to-service authentication (PROPOSED: short-lived signed service token or mTLS). Every call carries tenant id, correlation id, acting user id (for audit), idempotency key where relevant. |
| Wrapper checks | Caller is an allowed service; tenant exists and is active; requested company/site belongs to that tenant; payload validation; rate limits; timeouts; errors returned without ERPNext internals or secrets. |
| Wrapper ↔ ERPNext | One least-privilege ERPNext API user per site; credentials held only by the Wrapper (secret store / env, never in the Main Backend or Next.js). |
| ERPNext / MariaDB | Not publicly exposed; Docker internal networks; ERPNext desk UI access policy PENDING (Q-005). |

Note: the Wrapper cannot judge whether the *end user* may do something; it trusts the Main Backend for that, and checks only service identity and tenant scope. Both checks are required (defence in depth).

## 8. Deployment architecture (DRAFT)

| Component | Container | Exposed publicly? | Scales |
|---|---|---|---|
| Next.js | own container | Yes (behind reverse proxy) | horizontally |
| Main Backend | own container | Yes, API only (behind reverse proxy) | horizontally |
| Wrapper | own container | **No**, internal network only | horizontally (idempotency state in Wrapper DB) |
| Main PostgreSQL | own container / managed | No | |
| Wrapper DB | Separate schema/database on the same PostgreSQL server at first (ADR-011, approved) | No | |
| ERPNext stack | fresh frappe_docker install (custom image with India Compliance) | No (admin access policy Q-005) | per frappe_docker |

Each app has its own Dockerfile, env file and release cycle. Hosting target is still open (Q-014).

## 9. Risks and trade-offs of the Wrapper architecture

| Risk / cost | Effect | Mitigation |
|---|---|---|
| Extra network hop | Slower responses, one more thing that can fail | Timeouts layered (Main > Wrapper > ERPNext), health checks, keep Wrapper stateless where possible |
| Distributed failure ("did it post?") | Possible duplicates or lost postings | Idempotency key created and stored by Main Backend before the call; Wrapper enforces it |
| Two places for status | Main Backend status and Wrapper operation status can disagree | Main Backend status is the business truth; Wrapper status is technical; reconciliation job PENDING |
| More to build and run | Two NestJS apps, two CI pipelines, two deployments | Monorepo, shared lint/test conventions, generated client |
| Contract drift | Main Backend and Wrapper versions out of step | Versioned API (/v1), OpenAPI contract tests |
| Over-abstraction | Wrapper becomes a second business backend | Rule: no business rules in Wrapper; reviewed in design |
| ERPNext lifecycle leaks into contract | Replacement harder | Business-level operation names; documented in §6 |
| Benefit | Clear isolation of ERPNext, credentials in one place, ERPNext can be upgraded or replaced with less impact, Wrapper can be tested on its own | |
