# Company Management – Module BRD

**Module code:** COM
**Module status:** FIRST RELEASE, requirements APPROVED by owner 2026-12-14 (decision cards)
**Last updated:** 2026-12-14

## Plain-language summary
An admin sets up the textile company once, through our API (Swagger now, website later). Our backend stores the business details. The Wrapper creates the same company in ERPNext with the accounting basics: Indian rupee, ERPNext's standard chart of accounts for India, an April–March financial year, a default warehouse, and the company address with its GSTIN. The books start empty from a chosen date. Afterwards only the address, phone and email can be changed.

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-COM-001 | Create company from our app | An admin creates the company through the Main Backend API. It is saved at once; the background sync worker then creates the same company in ERPNext (ADR-007, REQ-ARC-014). | APPROVED |
| REQ-COM-002 | Several companies | Any number of companies. Each needs its own name, GSTIN and short code (accounting needs unique short codes). After sign-in the admin lands on a page that lists the companies, can add one, and opens one; every screen and report then shows that company only. Every admin sees every company until roles are decided (Q-003). Changed 2026-12-21 from "exactly one company". | APPROVED |
| REQ-COM-003 | GSTIN required | GSTIN is required, checked for format and check digit, its first 2 digits must match the chosen GST state code, and PAN is taken from it. | APPROVED |
| REQ-COM-004 | Accounting defaults | In ERPNext: currency INR, ERPNext standard chart of accounts for India, financial year April–March, ERPNext's default warehouses. | APPROVED |
| REQ-COM-005 | Fresh books | Books start fresh from a chosen start date. No opening balances (Q-018). | APPROVED |
| REQ-COM-006 | What can change | After setup only address, phone and email can change. The change is saved at once and sent to ERPNext in the background. Name, abbreviation, legal name, GSTIN, state and start date are locked. | APPROVED |
| REQ-COM-007 | Failure and retry | If accounting is down, the sync is retried automatically with growing delays (RETRY_REQUIRED). If ERPNext rejects it, or retries run out, it becomes FAILED with the reason and an admin can retry. Nothing is ever created twice. | APPROVED |

## Design
- Main Backend table `companies` and Wrapper table `tenants`: see [DATABASE_DESIGN.md](../../DATABASE/DATABASE_DESIGN.md) §2.3 and §3.1.
- Sync: saved changes are queued in `sync_jobs` in the same transaction and sent by the sync worker (ADR-007). The company shows `syncStatus` (PENDING / PROCESSING / SUCCESS / RETRY_REQUIRED / FAILED), `syncError` and `accountingReady`.
- The company id is the tenant id sent to the Wrapper (`X-Tenant-Id`, token `tid`).
- First release: one ERPNext site from the Wrapper's `.env`; one site per business is decided later (ADR-004).
- Endpoints: [API_DOCUMENTATION.md](../../API/API_DOCUMENTATION.md) §3.2 (backend) and §4 (Wrapper).
- Abbreviation: 2–10 capital letters/digits (ERPNext adds it to ledger and warehouse names).
- Legal name is locked too (it is printed on invoices and set on the ERPNext address).

## Pending Clarifications
- None blocking. Opening balances may come back as a separate feature later (Q-018 answered: start fresh).

## History
- 2026-12-14: First real run on the iMac failed: a new ERPNext site has no basic masters until its first-time setup (setup wizard) has run ("Could not find Warehouse Type: Transit"). Owner chose: the Wrapper runs ERPNext's first-time setup once, with the company's details, on the first company create (India, INR, Asia/Kolkata, standard chart, fiscal year from the books start date, GST tax templates and audit trail from India Compliance). Requirement wording unchanged; this is how REQ-COM-004 is delivered.
- 2026-12-14: Owner asked for a production-standard sync. Company create and contact updates now save at once and sync through the outbox + background worker (ADR-007, REQ-ARC-014). `setup_status/setup_error` replaced by the standard `sync_status/sync_error` + `accounting_ready_at`. Previous synchronous design kept in the register history.
- 2026-12-14: Placeholder replaced. Owner answered: create from our app; start fresh; GSTIN required; ERPNext standard chart for India; only contact details editable. Owner approved requirements and tables ("Approve as shown").
