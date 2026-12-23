# Default Masters – Module BRD

**Module code:** MST
**Module status:** FIRST RELEASE. Scope (REQ-MST-001..009) APPROVED by the owner on 2026-12-14 (decision cards). The choices in REQ-MST-006 are open (Q-021..Q-024).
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
| REQ-MST-005 | Lists and sales defaults | An admin adds and edits customer groups, supplier groups, item groups, territories, units and extra warehouses (warehouses stay in our app only, ADR-017). Roll and Piece are added to units (Meter and Kg exist). A default customer group and territory are set for sales. An entry that failed to reach accounting can be renamed or deleted; a customer and a customer group cannot share a name (owner, 2026-12-23). | APPROVED |
| REQ-MST-006 | Business rules | The owner chooses: purchase order required before a purchase invoice (Q-021); sales order required before a sales invoice (Q-022); supplier bill number must be unique per supplier, and required on GST purchases (Q-023, recommended yes); negative stock allowed or not (Q-024, currently not allowed). Also checked with the owner: GST round-off per tax component (currently off). Our backend applies the choices in accounting. | APPROVED (choices OPEN) |
| REQ-MST-007 | Terms and conditions | Optional standard terms and conditions text that can be printed on quotations and invoices. | APPROVED |
| REQ-MST-008 | Invoice print details | Company logo, authorised signature, the company bank details and registrations (e.g. MSME/Udyam, LUT) set once so they print on the GST invoice (India Compliance company print options). | APPROVED |
| REQ-MST-009 | TDS / TCS on purchases and sales | Tax Withholding Categories (e.g. 194Q on purchase of goods, 194C on contracts) with the TDS payable ledger, assigned to suppliers/customers it applies to, so purchase invoices deduct TDS automatically. Needed only if the business must deduct TDS/TCS (Q-026). | APPROVED |

## Checked against the official documentation (standing practice, owner 2026-12-14)
- ERPNext [Accounting Setup Checklist](https://docs.frappe.io/erpnext/accounting-setup-checklist): company and fiscal year (done in COM), chart of accounts and company defaults (present), bank and bank accounts with ledgers and modes of payment (MST-002/003), payment terms (MST-004), tax templates, tax categories and item tax templates (present), accounts settings, naming and print formats (MST-006/008; naming present), opening data (not needed: books start fresh, Q-018), test one full cycle before go-live (TESTING).
- ERPNext [Setting Up](https://docs.frappe.io/erpnext/setting-up.md): company, fiscal year, system settings, global defaults (all set), warehouses (present), users and permissions (our own admin login; the Wrapper user's roles are in erpnext/README.md).
- India Compliance [GST setup](https://docs.indiacompliance.app/docs/configuration/gst_setup): GST accounts (present: input, output, reverse charge; no cess, not needed for textiles), company GSTIN on company and address (done in COM), default sales/purchase and item tax templates (present), HSN on items (ITM), party GSTIN and GST state on addresses (CUS/SUP), reverse charge flag on suppliers (SUP), tax withholding (MST-009), company print options (MST-008).
- India Compliance [TDS configuration](https://docs.indiacompliance.app/docs/configuration/tds_configuration) and [e-Waybill and e-Invoice settings](https://docs.indiacompliance.app/docs/ewaybill-and-einvoice/gst_settings) (Q-025, Q-026).
- Later, not before the first transaction: period locking and closing, approval workflows, bank statement import and reconciliation (ACC / RPT modules).

## Out of scope here
- Subcontracting / job-work setup (release 1 has no job work).
- Item-wise HSN and GST rate: Item module (ITM).
- Customers and suppliers, including their bank accounts: CUS / SUP modules.
- E-invoice and e-way bill: decided before sales invoices (Q-025). E-way bill is switched on in India Compliance (₹50,000 limit) but no GST API account is connected.
- Advance-payment ledgers and other optional company ledgers: added if a later flow needs them.

## Design
- Tables: [DATABASE_DESIGN.md](../../DATABASE/DATABASE_DESIGN.md) §2.5: 4 tables, approved by the owner 2026-12-14 (company_bank_accounts, payment_terms_templates, master_list_entries, company_settings).
- Same standard as company setup: saved in our PostgreSQL, sent to accounting by the sync worker (ADR-007, REQ-ARC-014), each record shows its sync status.
- Wrapper calls follow the owner's Postman collection (`docs/postman/`), which checks before it creates.

## Rules chosen while building (APPROVED by the owner 2026-12-15, "merge" on PR 42 after reviewing them; first written as DRAFT 2026-12-14)
- Bank accounts: the first one added is the default automatically (accounting needs one). **Editing (owner rule, APPROVED 2026-12-15, replaces the rule below):** every field can change until a payment or other entry uses the account; accounting then renames the ledger and bank account records. Once the account is used, bank name, account name and account number are locked (IFSC, branch, default and active stay editable); to change them, disable the account and add a new one. Payments are not built yet, so the "used" check is a hook the payments module fills in. Every edit is written to the application log.
- ~~Bank name, account name and account number cannot change after saving~~ (approved 2026-12-15 04:04 UTC, superseded the same day at 05:00 UTC by the rule above; kept for history).
- The default bank account cannot be disabled; make another one the default first. A bank account used by a payment mode or printed on invoices cannot be disabled.
- Payment terms: the name cannot change after saving (it names the ERPNext template); credit days, default and active can. The default cannot be disabled. One rule per template: 100% due N days after the invoice date.
- Readiness (REQ-MST-001) checks the "Wire Transfer" payment mode for bank transfers (ERPNext's name) until REQ-MST-003 is built; units and lists are added with REQ-MST-005.

## Rules chosen while building part 2 (APPROVED by the owner 2026-12-15 05:08 UTC, "merge" on PR 45 after the five rules were listed; first written as DRAFT)
- Payment modes: Bank Transfer (NEFT/RTGS/IMPS) and UPI are created in accounting as bank-type modes (ERPNext has neither by default; its Wire Transfer, Bank Draft and Credit Card are left unused). A mode never chosen uses the default bank account; Cash always uses the company cash ledger. A bank account must be in accounting before it can be chosen.
- Lists: new groups and territories go directly under the list's root (e.g. "All Customer Groups"); sub-groups can be added later if needed. Names cannot change after saving. Groups and territories cannot be switched off in ERPNext, so "disabled" ones are only hidden in our app; disabled units are switched off in ERPNext too.
- ERPNext's own groups, territories and units are copied into our lists by one import call (safe to repeat), so the API lists everything. Roll and Piece are added by the admin as units (whole numbers only).
- Warehouses are kept only in our app (ADR-017). Tax withholding categories come with REQ-MST-009.
- The readiness check now looks for Bank Transfer instead of Wire Transfer.

## Pending Clarifications
- Q-021/Q-022 answered by ADR-017 (not required); Q-023 answered (bill number unique per supplier); Q-024 moved to the stock module (ADR-017); GST round-off per component answered: off, keep paise (REQ-MST-006), Q-025 (e-invoice / e-way bill), Q-026 (TDS/TCS).

## History
- 2026-12-14: ADR-017 (ERPNext accounting-only): warehouses are not sent to ERPNext; Q-021/Q-022 answered No (orders live in our app); perpetual inventory is switched off in ERPNext as part of MST-006; negative stock (Q-024) now concerns our app's stock.
- 2026-12-14: First plan (MST-001..004) replaced after the owner asked "only this master setup is needed?". A full check of the live ERPNext added payment modes, sales defaults, business rules and terms. Owner approved MST-001..007 (decision card).
- 2026-12-14: Owner asked to use the ERPNext and India Compliance documentation as a reference for every module. The docs check added REQ-MST-008 (invoice print details) and REQ-MST-009 (TDS/TCS) ; the owner approved both (decision card, 12:53 UTC). Also added: the GST purchase bill-number and round-off settings to MST-006.
- 2026-12-14: Owner answered Q-023: supplier bill number must be unique per supplier (13:18 UTC). Applied in accounting through Accounts Settings when MST-006 is built.
- 2026-12-14: Owner chose to keep GST round-off per tax component OFF: CGST/SGST/IGST keep paise, only the grand total is rounded (decision card, 13:19 UTC). All REQ-MST-006 choices are now settled.
- 2026-12-15: Owner approved the bank account / payment terms rules listed under "Rules chosen while building" by replying "merge" to PR 42 (04:04 UTC).
- 2026-12-15: Owner approved editing a bank account's name fields and number while it is unused (locked once used), replacing "never editable" (05:00 UTC, after asking why the number could not change).
- 2026-12-15: Owner approved the five part 2 rules (Bank Transfer and UPI as new modes, groups under the root, names fixed, groups/territories only hidden when disabled, warehouses only in our app) and asked to merge PR 45 (05:08 UTC).
