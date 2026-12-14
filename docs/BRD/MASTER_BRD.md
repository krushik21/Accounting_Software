# Master Business Requirements Document (BRD)

**Product:** Accounting Software (working name, to be confirmed)
**Document version:** 0.8
**Document status:** DRAFT. Nothing in this document is approved yet.
**Last updated:** 2026-12-14
**Owner:** krunal suresh

> This is the single source of truth for the project. No feature is developed unless it is documented here (or in a linked module BRD) and marked APPROVED by the owner.

---

## 0. How to read this document

| Label | Meaning |
|---|---|
| **CONFIRMED** | Stated by the owner. |
| **ASSUMPTION** | Our working guess. Must be confirmed before it becomes a requirement. |
| **PROPOSED** | A module or feature we think may be needed. Not a requirement until approved. |

Requirement BRD statuses: `DRAFT`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `DEPRECATED`.
Development statuses: `NOT_STARTED`, `IN_PROGRESS`, `CODE_COMPLETED`, `TESTING`, `COMPLETED`, `BLOCKED`.
Test statuses: `PENDING`, `PASSED`, `FAILED`, `NOT_APPLICABLE`.

Requirement ID format: `REQ-<MODULE>-<NNN>` (for example `REQ-CUS-001`). IDs are never reused, even when a requirement is rejected or deprecated.

---

## 1. Purpose of the product

**CONFIRMED:** We are building accounting software.

**CONFIRMED (2026-12-14):** The first version targets **textile businesses**. After it is built and tested, the software will be extended to other kinds of businesses. So textile-specific needs come first, but the design must not lock the product to textiles.

**ASSUMPTION:** Because other businesses will be added later, the software will serve many separate businesses (multi-business). Who those businesses are (own, clients, or paying sign-ups) is still open in Q-001.

**Not yet defined (see OPEN_QUESTIONS.md):**
- What business problem it solves and for whom (own business, clients, or sold as a product).
- What kinds of businesses will use it (trading, manufacturing, services, retail).
- Whether it replaces an existing tool (for example Tally, Zoho Books, spreadsheets).

## 2. Business objectives

To be filled in after the owner answers the open questions. No objectives are recorded yet so that none are invented.

## 3. Architecture and technology stack

**Current architecture: Architecture 1, Separate NestJS ERPNext Wrapper (ADR-001, APPROVED BY PROJECT OWNER 2026-12-14).** The earlier three-component design is SUPERSEDED and kept in the changelog and in [../ARCHITECTURE/history/](../ARCHITECTURE/history/ARCHITECTURE_v1_SUPERSEDED.md).

| Component | Technology | Role |
|---|---|---|
| Frontend | Next.js (React, TypeScript) | All screens; talks only to the Main Backend |
| Main Backend | NestJS (TypeScript) + PostgreSQL | Users, roles, companies, customers, suppliers, items, sales and purchase workflows, business rules, application status. Never calls ERPNext. |
| ERPNext Wrapper | NestJS (TypeScript), separate app | The only component that talks to ERPNext: translation, ERPNext auth, document lifecycle, tenant → site/company mapping, retries, idempotency, integration logs. No business rules, no accounting logic. |
| Accounting engine | ERPNext v16 + India Compliance (Docker) | Ledgers, vouchers, stock ledger, GST, financial reports |
| ERPNext database | MariaDB | ERPNext only; never accessed by our apps |

Flow: **Next.js → Main Backend → ERPNext Wrapper → ERPNext.**

**Plain-language explanation:** ERPNext already knows double-entry accounting (every transaction is a debit in one account and a credit in another), so we don't rebuild it. The Wrapper is a translator. The Main Backend says "post this sales invoice" in our own words, and the Wrapper turns that into ERPNext's format, sends it, and translates the answer back. If we ever replace ERPNext, mostly the translator changes, not the business backend. Some things would still change, and those are listed in ARCHITECTURE.md §6.

Key confirmed points:
- The frontend never talks to the Wrapper or ERPNext. Whether an admin may ever use ERPNext's own screens is open (Q-005).
- Masters live in the Main Backend's PostgreSQL and are synced to ERPNext through the Wrapper. The Main Backend stores the reference that the Wrapper returns.
- GST is handled by the India Compliance app (ADR-005).
- The product will support multiple businesses. The Wrapper maps each business to its ERPNext site/company (ADR-004 pending).
- The Wrapper has its own small database for tenant mapping, duplicate protection and job status, with no copy of master data (ADR-011, approved 2026-12-14).

Details: [ARCHITECTURE.md](../ARCHITECTURE/ARCHITECTURE.md) · [ARCHITECTURE_DECISIONS.md](../ARCHITECTURE/ARCHITECTURE_DECISIONS.md) · [DATABASE_DESIGN.md](../DATABASE/DATABASE_DESIGN.md) · [ERPNext_INTEGRATION.md](../INTEGRATION/ERPNext_INTEGRATION.md) · [API_DOCUMENTATION.md](../API/API_DOCUMENTATION.md) · [DEVELOPMENT_SETUP.md](../DEVELOPMENT/DEVELOPMENT_SETUP.md)

## 4. Users and roles

Not yet defined. See Q-003 and Q-004.

## 5. Scope

### 5.0 First release scope (CONFIRMED by owner, 2026-12-14)

**Delivery approach (owner, 2026-12-14):** backend first. Every feature is built in the Main Backend and Wrapper and tested with Swagger UI (changed from Postman, owner 2026-12-14). The frontend (Next.js screens) is built only after all backend testing is complete.

The software will **not** track production operations (no manufacturing or job-work tracking). The first release covers buying and selling for **one textile company**, built in this order:

0. **Authentication (admin login)**: admin user, login, roles and permissions. Added by owner 2026-12-14 (comes before company setup, because company setup needs a logged-in admin).
1. **Company setup**: create the textile company. Discussed with the owner after Authentication is done.
2. **Masters**: first the default masters the company needs before any transaction (bank accounts, payment modes, payment terms, units, business rules: [DEFAULT_MASTERS.md](MODULES/DEFAULT_MASTERS.md), owner 2026-12-14), then customers, suppliers, items.
3. **Purchase cycle**: Purchase Order → Purchase Receipt → Purchase Invoice → Payment to supplier. Since ADR-017 (owner, 2026-12-14): the order and receipt live only in our app; the invoice and payment also go to ERPNext.
4. **Sales cycle**: Sales Order → Delivery Note → Sales Invoice → Payment from customer. Since ADR-017: the order and delivery note live only in our app; the invoice and payment also go to ERPNext.
   *Stock* (warehouses, quantities, movements) is managed only in our app; ERPNext is the accounting engine only (ADR-017). Returns: goods movement in our app; credit/debit notes also go to ERPNext (owner, 2026-12-14).
   *History:* until 2026-12-14 all of these documents were planned in ERPNext.
5. **Records and GST**: accounting records, reports and GST.

Plain-language meaning of each document:
- *Purchase Order (PO)*: what we ask the supplier to send.
- *Purchase Receipt (PR)*: the goods actually received. Stock goes up.
- *Purchase Invoice (PI)*: the supplier's bill. We now owe them money, and input GST is recorded.
- *Sales Order (SO)*: what the customer has ordered from us.
- *Delivery Note (DN)*: the goods actually sent. Stock goes down.
- *Sales Invoice (SI)*: our bill to the customer. They now owe us money, and output GST is recorded.
- *Payment*: money paid or received, which settles the bill.

**ASSUMPTION:** Because purchase receipts and delivery notes move goods, stock quantities are tracked. This makes ADR-002 (who owns stock) important for the purchase and sales cycles.


### 5.1 Proposed modules (all PROPOSED, none approved)

These come from the owner's suggested folder structure. Each one needs confirmation of whether it is in scope and in which phase.

| Code | Module | Module BRD | Status |
|---|---|---|---|
| AUTH | Authentication and user access | [AUTHENTICATION.md](MODULES/AUTHENTICATION.md) | FIRST RELEASE, requirements recorded (REQ-AUTH-001..008) |
| COM | Company management | [COMPANY_MANAGEMENT.md](MODULES/COMPANY_MANAGEMENT.md) | FIRST RELEASE, requirements approved (REQ-COM-001..007) |
| CUS | Customer management | [CUSTOMER_MANAGEMENT.md](MODULES/CUSTOMER_MANAGEMENT.md) | PROPOSED |
| SUP | Supplier management | [SUPPLIER_MANAGEMENT.md](MODULES/SUPPLIER_MANAGEMENT.md) | PROPOSED |
| ITM | Item management | [ITEM_MANAGEMENT.md](MODULES/ITEM_MANAGEMENT.md) | PROPOSED |
| SAL | Sales management | [SALES_MANAGEMENT.md](MODULES/SALES_MANAGEMENT.md) | PROPOSED |
| PUR | Purchase management | [PURCHASE_MANAGEMENT.md](MODULES/PURCHASE_MANAGEMENT.md) | PROPOSED |
| INV | Inventory management | [INVENTORY_MANAGEMENT.md](MODULES/INVENTORY_MANAGEMENT.md) | PROPOSED |
| ACC | Accounting | [ACCOUNTING.md](MODULES/ACCOUNTING.md) | PROPOSED |
| RPT | Reports | [REPORTS.md](MODULES/REPORTS.md) | PROPOSED |

### 5.2 Possible additional modules (PROPOSED for discussion only)

Common in Indian accounting software; listed so the owner can decide, not because they are required.

| Code | Module | Why it might be needed |
|---|---|---|
| GST | GST and tax compliance | GST invoices, HSN/SAC codes, GSTR-1/3B data, e-invoice and e-way bill |
| BNK | Banking and payments | Receipts, payments, bank reconciliation |
| SET | Settings and masters | Tax templates, number series, financial year |
| AUD | Audit trail | Who changed what and when |

### 5.3 Out of scope

Nothing is confirmed out of scope yet.

## 6. Cross-cutting requirements (to be defined)

Multi-company, financial year handling, currency, GST, numbering of documents, audit trail, data import from other software, backups, hosting. See OPEN_QUESTIONS.md.

## 6a. Project phase and approach (CONFIRMED by owner, 2026-12-14)

The project is in the **requirement analysis and architecture finalization** phase. No code repository exists yet. The order agreed is:

1. Finalize the complete BRD.
2. Finalize the technical architecture.
3. Finalize the database architecture.
4. Finalize the module structure.
5. Finalize the development technology stack.

Only after these are approved will GitHub repositories be created, shaped by the final architecture. Until then, all documentation is kept in the project files.

Note: the stack in section 3 is the owner's starting point and is itself subject to final approval in step 5.

## 7. Release plan

Not yet defined. A first release (MVP) scope will be proposed after the key questions are answered.

## 8. Related documents

- [REQUIREMENT_REGISTER.md](REQUIREMENT_REGISTER.md): every requirement and its status
- [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md): questions waiting for the owner
- [CHANGELOG.md](CHANGELOG.md): history of changes to requirements and scope
- [MODULES/_MODULE_TEMPLATE.md](MODULES/_MODULE_TEMPLATE.md): the 22-section template every module BRD follows
- Technical docs (DRAFT): [ARCHITECTURE](../ARCHITECTURE/ARCHITECTURE.md), [DATABASE](../DATABASE/DATABASE_DESIGN.md), [INTEGRATION](../INTEGRATION/ERPNext_INTEGRATION.md), [API](../API/API_DOCUMENTATION.md), [DEVELOPMENT](../DEVELOPMENT/DEVELOPMENT_SETUP.md), `../TESTING/`
