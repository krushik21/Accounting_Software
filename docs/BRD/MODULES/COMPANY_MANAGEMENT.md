# Company Management – Module BRD

**Module code:** COM
**Module status:** FIRST RELEASE, requirements APPROVED by owner 2026-12-14 (decision cards)
**Last updated:** 2026-12-14

## Plain-language summary
An admin sets up the textile company once, through our API (Swagger now, website later). Our backend stores the business details. The Wrapper creates the same company in ERPNext with the accounting basics: Indian rupee, ERPNext's standard chart of accounts for India, an April–March financial year, a default warehouse, and the company address with its GSTIN. The books start empty from a chosen date. Afterwards only the address, phone and email can be changed.

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-COM-001 | Create company from our app | An admin creates the company through the Main Backend API. The backend saves it and the Wrapper creates the same company in ERPNext automatically. | APPROVED |
| REQ-COM-002 | One company | First release supports exactly one company; a second attempt is refused. | APPROVED |
| REQ-COM-003 | GSTIN required | GSTIN is required, checked for format and check digit, its first 2 digits must match the chosen GST state code, and PAN is taken from it. | APPROVED |
| REQ-COM-004 | Accounting defaults | In ERPNext: currency INR, ERPNext standard chart of accounts for India, financial year April–March, ERPNext's default warehouses. | APPROVED |
| REQ-COM-005 | Fresh books | Books start fresh from a chosen start date. No opening balances (Q-018). | APPROVED |
| REQ-COM-006 | What can change | After setup only address, phone and email can change, and they are updated in ERPNext too. Name, abbreviation, legal name, GSTIN, state and start date are locked. | APPROVED |
| REQ-COM-007 | Failure and retry | If accounting setup fails, the company is saved with status FAILED and the reason; an admin can retry. A retry never creates anything twice. | APPROVED |

## Design
- Main Backend table `companies` and Wrapper table `tenants`: see [DATABASE_DESIGN.md](../../DATABASE/DATABASE_DESIGN.md) §2.3 and §3.1.
- The company id is the tenant id sent to the Wrapper (`X-Tenant-Id`, token `tid`).
- First release: one ERPNext site from the Wrapper's `.env`; one site per business is decided later (ADR-004).
- Endpoints: [API_DOCUMENTATION.md](../../API/API_DOCUMENTATION.md) §3.2 (backend) and §4 (Wrapper).
- Abbreviation: 2–10 capital letters/digits (ERPNext adds it to ledger and warehouse names).
- Legal name is locked too (it is printed on invoices and set on the ERPNext address).

## Pending Clarifications
- None blocking. Opening balances may come back as a separate feature later (Q-018 answered: start fresh).

## History
- 2026-12-14: Placeholder replaced. Owner answered: create from our app; start fresh; GSTIN required; ERPNext standard chart for India; only contact details editable. Owner approved requirements and tables ("Approve as shown").
