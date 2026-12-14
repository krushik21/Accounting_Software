# Default Masters – Module BRD

**Module code:** MST
**Module status:** FIRST RELEASE. Scope (REQ-MST-001..007) APPROVED by the owner on 2026-12-14 (decision card). The choices in REQ-MST-006 are open (Q-021..Q-024).
**Last updated:** 2026-12-14

## Plain-language summary
Before the first purchase or sale, the company needs a few basic records in accounting: its bank account, the ways it pays and gets paid (cash, bank transfer, cheque, UPI), payment terms such as "Net 30 days", the units it sells in (metre, roll, kg, piece), and a few business rules. ERPNext's one-time setup and India Compliance already created most of the accounting base. This module adds what is missing and lets an admin keep it up to date through our API.

## What already exists (checked on the live ERPNext, 2026-12-14; nothing to build)
- Default ledgers on the company: debtors, creditors, sales, cost of goods sold, cash, round-off, write-off, exchange gain/loss, stock received but not billed, stock in hand, stock adjustment. Perpetual inventory on. Main cost center.
- GST: India Compliance GST accounts mapped (input/output CGST, SGST, IGST, reverse charge). 7 item tax templates (5, 12, 18, 28%, nil, exempt, non-GST), 4 sales and 4 purchase GST templates, tax categories (in-state, out-state, reverse charge, composition), HSN/SAC list, HSN validation (6 digits) and HSN-wise tax breakup on.
- Printing: "GST Tax Invoice" print format and a default letter head.
- Price lists: Standard Buying and Standard Selling (INR).
- Warehouses: Stores, Finished Goods, Work In Progress, Goods In Transit.
- Customer, supplier, item groups and territories (ERPNext defaults).
- Document numbering, e.g. PO `PUR-ORD-.YYYY.-`, Sales Invoice `SINV-.YY.-` (13 characters, inside the GST 16-character limit).

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-MST-001 | Readiness check | A read-only API shows, for the company, whether each item needed before transactions exists in accounting (bank account, payment modes with accounts, payment terms, units, sales defaults, GST setup, default ledgers) and flags what is missing. | APPROVED |
| REQ-MST-002 | Company bank accounts | An admin adds, edits and disables the company's bank accounts: bank name, account name, account number, IFSC, branch. Each gets its own ledger under "Bank Accounts" in accounting. One is marked default and becomes the company's default bank account. | APPROVED |
| REQ-MST-003 | Payment modes | Cash, Bank Transfer, Cheque and UPI exist, each linked to the right ledger (Cash to the cash ledger, the others to a chosen bank account). An admin can change the link. | APPROVED |
| REQ-MST-004 | Payment terms | An admin creates payment terms templates (e.g. "Net 30 Days": 100% due 30 days after the invoice date) and marks one as the default for customers and suppliers. | APPROVED |
| REQ-MST-005 | Lists and sales defaults | An admin adds and edits customer groups, supplier groups, item groups, territories, units and extra warehouses. Roll and Piece are added to units (Meter and Kg exist). A default customer group and territory are set for sales. | APPROVED |
| REQ-MST-006 | Business rules | The owner chooses: purchase order required before a purchase invoice (Q-021); sales order required before a sales invoice (Q-022); supplier bill number must be unique per supplier (Q-023, recommended yes); negative stock allowed or not (Q-024, currently not allowed). Our backend applies the choices in accounting. | APPROVED (choices OPEN) |
| REQ-MST-007 | Terms and conditions | Optional standard terms and conditions text that can be printed on quotations and invoices. | APPROVED |

## Out of scope here
- Subcontracting / job-work setup (release 1 has no job work).
- Item-wise HSN and GST rate: Item module (ITM).
- Customers and suppliers, including their bank accounts: CUS / SUP modules.
- E-invoice and e-way bill: decided before sales invoices (Q-025). E-way bill is switched on in India Compliance (₹50,000 limit) but no GST API account is connected.
- Advance-payment ledgers and other optional company ledgers: added if a later flow needs them.

## Design (DRAFT, to be detailed and approved before building)
- Same standard as company setup: saved in our PostgreSQL, sent to accounting by the sync worker (ADR-007, REQ-ARC-014), each record shows its sync status.
- Wrapper calls follow the owner's Postman collection (`docs/postman/`), which checks before it creates.

## Pending Clarifications
- Q-021..Q-024 (REQ-MST-006 choices), Q-025 (e-invoice / e-way bill).

## History
- 2026-12-14: First plan (MST-001..004) replaced after the owner asked "only this master setup is needed?". A full check of the live ERPNext added payment modes, sales defaults, business rules and terms. Owner approved MST-001..007 (decision card).
