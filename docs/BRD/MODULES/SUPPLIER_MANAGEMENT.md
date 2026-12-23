# Supplier Management – Module BRD

**Module code:** SUP
**Module status:** FIRST RELEASE. Requirements REQ-SUP-001..011, the rules in §6 and the tables in DATABASE_DESIGN §2.8 **APPROVED** by the owner on 2026-12-15 09:29 UTC (decision card "Approve, build all in PR 48"). Shared party rules follow the owner's answers in the Customers thread. Written from the owner's answers (decision cards, 2026-12-15 09:17–09:22 UTC) and the shared party answers given in the Customers thread.
**Last updated:** 2026-12-15

> Every requirement carries an ID `REQ-SUP-NNN` and a BRD status. Anything not decided by the owner is labelled **DRAFT** or **ASSUMPTION**. Rules shared with customers (addresses, contacts, GSTIN, codes, edit rules) are decided once in the Customers thread and apply to both; they are marked **SHARED**.

## 1. Plain-language summary
A **supplier** is anyone the company buys from: fabric mills, yarn dealers, garment makers, and service providers such as transporters. For each supplier we keep its name, a supplier group, its GST details (GSTIN, GST type, PAN), addresses, contact people, bank accounts (to pay them), its usual credit days, whether TDS must be cut from its payments and under which section, whether it bills under reverse charge, and whether it is an MSME.

Suppliers are saved in our PostgreSQL first and then sent to ERPNext (accounting engine, ADR-017) by the background sync (ADR-007), because purchase invoices and payments in ERPNext need the supplier.

**TDS in simple words:** for some payments (e.g. buying goods above ₹50 lakh a year when turnover is above ₹10 crore, or paying a transporter/contractor) the law says the buyer must keep back a small % of the payment and pay it to the income tax department. The supplier's **TDS section** tells the software which rule and % to use. **Reverse charge** means the buyer, not the supplier, pays the GST to the government (common for transport companies, "GTA"). **MSME** suppliers (Udyam registered) must be paid within 45 days, or the expense can't be claimed in that year's income tax (section 43B(h)).

## 2. Business objective
- One clean supplier list used by purchase orders, receipts, bills, payments and reports.
- Purchase bills pick up the right GST state, reverse charge, TDS and due date automatically from the supplier.
- Payments go to the right bank account; MSME bills can later be warned about before 45 days pass.

## 3. Scope
**In:** suppliers, supplier addresses, contacts, bank accounts, supplier group, GST category/GSTIN/PAN, payment terms per supplier, TDS section per supplier, the TDS sections list (import from ERPNext + TDS payable ledger, part of REQ-MST-009), reverse charge switch, MSME details, disable/enable, sync to ERPNext with status and retry.

**Out (release 1, DRAFT):** supplier portal users, supplier scorecards, hold/block supplier, lower deduction certificates (TDS at a lower rate by certificate; can be added later), TCS on sales (customers side, not asked), GSTIN live verification from the GST portal (needs a paid GST API account in India Compliance, Q-025), bulk import from Excel, one party that is both customer and supplier (later, "common party accounting"), foreign suppliers in other currencies (INR only).

## 4. User roles and permissions
Admins only (release 1, as in AUTH). Every create/edit/disable is written to the application log with the admin's id.

## 5. Functional requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-SUP-001 | Suppliers | An admin creates, edits, lists, searches and disables suppliers: code, name, supplier type (Company / Individual / Partnership, the types ERPNext has; owner, 2026-12-23), supplier group, GST category, GSTIN, PAN, notes. | APPROVED |
| REQ-SUP-002 | Supplier addresses | **SHARED** (owner, 09:17 UTC): one main billing address plus any number of extra billing/shipping addresses. Each address has its own GST state and, for registered suppliers, GSTIN. | APPROVED |
| REQ-SUP-003 | Supplier contacts | **SHARED**: contact people with name, email, mobile, phone; one primary. | APPROVED |
| REQ-SUP-004 | Supplier bank accounts | Owner (09:17 UTC): one or more bank accounts per supplier (bank name, account holder name, account number, IFSC, branch), one marked default. Shown when paying the supplier. | APPROVED |
| REQ-SUP-005 | Payment terms per supplier | Owner (09:22 UTC): each supplier may have its own payment terms (e.g. Net 45, from REQ-MST-004); empty = company default. Purchase bills take their due date from it. | APPROVED |
| REQ-SUP-006 | TDS section per supplier | Owner (09:19 UTC): the company deducts TDS. A supplier may have a TDS section picked from the TDS sections list. A supplier with a TDS section must have a PAN (without PAN, the law asks for a higher rate). | APPROVED |
| REQ-SUP-007 | TDS sections list | Owner (09:21 UTC, built in this PR): the ready TDS sections in ERPNext ("Tax Withholding Category", rates and limits included) are copied into our list by an import that is safe to repeat; the admin picks the TDS payable ledger once; each section used gets that ledger for the company in ERPNext. Completes REQ-MST-009 for TDS (TCS not included). | APPROVED |
| REQ-SUP-008 | Reverse charge suppliers | Owner (09:21 UTC): a per-supplier "reverse charge" switch. Purchase bills from that supplier are created as reverse charge (the company pays the GST). | APPROVED |
| REQ-SUP-009 | MSME details | Owner (09:21 UTC): MSME type (Micro / Small / Medium / not MSME) and Udyam number (UDYAM-XX-00-0000000). Used later for the 45-day payment warning (reports module). | APPROVED |
| REQ-SUP-010 | Edit and disable rules | **SHARED**: what can change after the supplier is used on a bill (asked in the Customers thread). Suppliers are never deleted, only disabled; a disabled supplier can't be chosen on new documents. | APPROVED |
| REQ-SUP-011 | Sync to ERPNext | Every supplier change (with its addresses and contacts) and every bank account is queued in the sync outbox (ADR-007) and sent to ERPNext by the worker; each record shows its sync status and an admin can retry a failed sync. | APPROVED |

Supplier bill numbers must be unique per supplier (Q-023, already decided): enforced in the purchase invoice module (PUR), not here.

## 6. Business rules (APPROVED 2026-12-15 09:29 UTC with the BRD)
1. **Code (SHARED, DRAFT until the Customers answer):** proposed auto code `SUPP-0001`, `SUPP-0002`… per company, never changes.
2. **Name** unique per company (case-insensitive), max 140 characters. ASSUMPTION: needed so ERPNext's "check supplier by name" (Postman) can't pick a different supplier.
3. **GST category** one of: Registered Regular, Registered Composition, Unregistered, SEZ, Overseas, UIN Holders, Deemed Export, Tax Deductor (India Compliance values). Registered/SEZ/UIN/Tax Deductor need a valid GSTIN (format + check digit, existing validator); Unregistered/Overseas have none (SHARED, DRAFT until the Customers answer on GSTIN).
4. **PAN** = characters 3–12 of the GSTIN when there is one; otherwise typed (format AAAAA9999A). Required when a TDS section is set.
5. **Address GSTIN** must belong to the same PAN as the supplier (one PAN can have one GSTIN per state). The main billing address's state decides in-state (CGST+SGST) or out-of-state (IGST) on bills.
6. **Bank accounts:** IFSC 4 letters + 0 + 6 letters/digits (same check as company bank accounts); account number 6–18 digits; one default per supplier; account number unique per supplier. Disabled, never deleted.
7. **TDS sections:** imported names are kept exactly as ERPNext has them. Note: from 1 April 2026 the new Income-tax Act 2025 renumbers TDS sections (old 194C/194J/194Q move into section 393). ERPNext's ready list may still carry the old names; the admin/CA checks names and rates before use (DRAFT). Rates and limits stay in ERPNext; we show them read-only.
8. **Reverse charge** and **MSME** are kept in our app; they are applied on purchase bills (reverse charge) and reports (MSME). ERPNext has no supplier field for them.
9. **Disable** is the only removal, for suppliers, addresses, contacts and bank accounts.

## 7. Workflow
1. (Once) Admin imports TDS sections and sets the TDS payable ledger.
2. Admin creates a supplier with its main billing address (and optional contacts, more addresses, bank accounts).
3. Each save queues a sync job; the worker sends the supplier with addresses and contacts, then its bank accounts; the record shows SUCCESS or the error; the admin can retry.

## 8. Input fields
**Supplier:** name*, supplier_type*, supplier_group* (SUPPLIER_GROUP list), gst_category*, gstin (per rule 3), pan (per rule 4), payment_terms (optional), tds_section (optional), reverse_charge (default no), msme_type (default not MSME), udyam_no (if MSME), notes; addresses[] (at least the main billing address), contacts[].
**Address (SHARED):** address_type* (BILLING/SHIPPING), title, line1*, line2, city*, state_code*, pincode* (6 digits), country (India), gstin, is_primary.
**Contact (SHARED):** first_name*, last_name, email, mobile, phone, is_primary.
**Bank account:** bank_name*, account_holder_name*, account_number*, ifsc*, branch, is_default.
**TDS settings:** tds_payable_ledger* (default "TDS Payable - ABBR").

## 9. Output fields
All inputs plus: id, code, is_active, is_used, erp_name, sync_status, sync_error, created/updated by and at; for bank accounts erp_bank_account; for TDS sections the ERPNext rate and limits (read-only).

## 10. Field validations
Required fields above; GSTIN format, check digit and state code; PAN format; GSTIN/PAN match; pincode 6 digits; email/phone format (SHARED); group, payment terms and TDS section must be active entries; IFSC format; Udyam format; exactly one main billing address.

## 11. Status management
Suppliers, addresses, contacts, bank accounts: **Active / Disabled**. Sync status per record: PENDING → PROCESSING → SUCCESS, or RETRY_REQUIRED / FAILED (ADR-007).

## 12. Business scenarios
- Registered fabric mill in Gujarat (GSTIN 24…), Net 45, TDS section for purchase of goods, MSME Small, two bank accounts.
- Yarn dealer in Maharashtra (out-of-state → IGST), Net 30, not MSME.
- Transport company (GTA), reverse charge on, TDS section for contractors.
- Unregistered local tailor: no GSTIN, PAN typed, no TDS.

## 13. Error scenarios
Duplicate name; invalid GSTIN/PAN or mismatch; TDS section without PAN; no main billing address; disabled group/terms/section; second default bank account; ERPNext unreachable (RETRY_REQUIRED, retried automatically); ERPNext rejects (FAILED with reason, admin retry); bank account sent before its supplier exists in ERPNext (waits, RETRY_REQUIRED); TDS payable ledger not set when a section is used (FAILED with message).

## 14. Accounting impact
Supplier is the party on purchase invoices and payments in ERPNext; balances go to the company's default payable account ("Creditors - ABBR"). TDS deducted goes to the TDS payable ledger. No per-supplier payable account in release 1 (DRAFT).

## 15. Inventory impact
None.

## 16. GST impact
GST category and GSTIN decide B2B input credit and GSTR-2B matching; address state decides CGST/SGST vs IGST; reverse charge bills post GST as payable by the company (India Compliance reverse charge accounts exist, see MST docs check).

## 17. Database requirements (PostgreSQL)
See [DATABASE_DESIGN.md §2.7](../../DATABASE/DATABASE_DESIGN.md) (DRAFT): `suppliers`, `supplier_addresses`, `supplier_contacts`, `supplier_bank_accounts`; TDS sections use the existing `master_list_entries` with list type `TDS_CATEGORY`; the ledger uses the existing `company_settings.tds_payable_ledger`. Standard sync columns, disable instead of delete.

## 18. API requirements (Main Backend, all responses in Swagger, REQ-API-003)
| Method | Path | Purpose |
|---|---|---|
| POST | /tds-sections/import | Copy ERPNext's TDS sections into our list (safe to repeat) |
| GET | /tds-sections | List sections with ERPNext rates/limits |
| PUT | /tds-sections/ledger | Set the TDS payable ledger |
| GET / POST | /suppliers | List (search, group, GST category, TDS, MSME, active, sync status) / create with addresses + contacts |
| GET / PATCH | /suppliers/:id | Read / edit |
| POST | /suppliers/:id/disable, /enable | Disable / enable |
| POST / PATCH | /suppliers/:id/addresses[/:addressId] | Add / edit / disable an address |
| POST / PATCH | /suppliers/:id/contacts[/:contactId] | Add / edit / disable a contact |
| GET / POST / PATCH | /suppliers/:id/bank-accounts[/:bankAccountId] | List / add / edit / disable bank accounts |
| (existing) | /sync-jobs, retry | See and retry sync jobs |

## 19. ERPNext integration (Wrapper; follows the owner's Postman Supplier folder)
**Analysed:** Supplier folder and Masters › Supplier Group / Supplier Address (GST) in `docs/postman/ERPNext_API_Automation.postman_collection.json`.
- **Postman does:** check by supplier_name (`GET /api/resource/Supplier?filters=…`), create (`POST /api/v2/document/Supplier` with supplier_name, supplier_type, supplier_group, country, default_currency, payment_terms, gstin, pan), create Address (address_type, lines, city, state, gst_state, pincode, gstin, gst_category, links[Supplier]) and Contact (email_ids, phone_nos, links[Supplier]), create party Bank Account (account_name, bank, bank_account_no, is_company_account 0, party_type Supplier, party, is_default), then `PUT` supplier_primary_address / supplier_primary_contact. Also an insert_many variant.
- **We send:** the same fields plus gst_category, tax_withholding_category, disabled; addresses and contacts nested in one Wrapper call `PUT /api/v1/suppliers/:ref` using the shared party-links helper (built with Customers); bank accounts by `PUT /api/v1/suppliers/:ref/bank-accounts/:ref` (Bank doc checked/created first; IFSC in branch_code). TDS: `GET /api/v1/tds-sections` (Tax Withholding Category list with rates) and `PUT /api/v1/tds-sections/:name/account` (adds the company + TDS payable ledger row).
- **Not sent:** reverse charge, MSME, notes (our app only).
- **Order:** supplier group, payment terms and TDS section must already be in ERPNext; bank accounts wait for their supplier (RETRY_REQUIRED, retried automatically).

## 20. Acceptance criteria
1. Each scenario in §12 created through Swagger shows SUCCESS after sync, and the supplier, addresses, contacts and bank accounts appear in ERPNext linked to it with the right GST fields and TDS category.
2. Imported TDS sections show ERPNext's rates; using one adds the company's TDS ledger in ERPNext.
3. Validation errors in §13 return the shared error format.
4. Every endpoint shows all success and error responses in Swagger.
5. Unit tests for rules, sync handlers and Wrapper calls; e2e tests; CI green; iMac test against the real ERPNext.

## 21. Dependencies
Company setup (COM), supplier groups and payment terms (REQ-MST-004/005), sync outbox (ADR-007), India Compliance (GST category, GSTIN, PAN fields; ADR-005), shared party code from the Customers module.

## 22. Pending clarifications
- SHARED answers still coming from the Customers thread: code auto vs typed, GSTIN required or optional, contact fields, what is locked after use.
- Later: lower deduction certificates, supplier hold/block, bulk import.

## 23. Checked against the official documentation (owner rule 2026-12-14)
- ERPNext [Supplier](https://docs.frappe.io/erpnext/supplier.md): supplier type, group (copies payment terms), billing currency, payment terms template, many addresses/contacts with a primary, per-company payable account, tax category, tax withholding category/group, is transporter, allow invoice without PO/receipt, disabled, hold/block, naming by name or series. Added: supplier type, payment terms (REQ-SUP-005), TDS section (REQ-SUP-006), out-of-scope list (§3).
- ERPNext [Tax Withholding Category](https://docs.frappe.io/erpnext/tax-withholding-category.md): set on the supplier; rate rows with single and cumulative thresholds; company-wise liability account. Added: REQ-SUP-007 (ledger per company).
- ERPNext [Supplier Group](https://docs.frappe.io/erpnext/user/manual/en/supplier-group): default payment terms/accounts per group. Nothing new (groups exist from REQ-MST-005).
- India Compliance [TDS configuration](https://docs.indiacompliance.app/docs/configuration/tds_configuration): ~28 ready categories with rate and thresholds, TDS payable account per company, "Apply Tax Withholding Amount" on purchase invoices. Added: import of ready sections (REQ-SUP-007).
- India Compliance [GSTIN verification](https://docs.indiacompliance.app/docs/miscellaneous/gstin_verification): autofill party from GSTIN needs GSP API credentials. Kept out (§3, Q-025).
- India Compliance [Lower Deduction Certificate](https://docs.indiacompliance.app/docs/miscellaneous/lower_deduction_certificate): out for release 1 (§3).
- India Compliance [GST setup](https://docs.indiacompliance.app/docs/configuration/gst_setup): party GSTIN and GST state on addresses, reverse charge on suppliers. Added: rule 5 and REQ-SUP-008.
- Income-tax Act 2025 (from 1 April 2026) renumbering of TDS sections (e.g. [ClearTax summary](https://cleartax.in/s/tds-and-tcs-changes-from-april-2026)): Added rule 7 (check imported names/rates).

## History
- 2026-12-14: placeholder; one-line DRAFT REQ-SUP-001 "Create and maintain suppliers".
- 2026-12-15: Owner asked to build customers and suppliers in parallel, each as one full PR like Items. Owner answers (decision cards): many addresses per party (09:17, shared), supplier bank accounts one or more (09:17), company deducts TDS (09:19, answers Q-026 for TDS), TDS sections list built in this PR (09:21), reverse charge switch per supplier (09:21), MSME details (09:21), payment terms per supplier (09:22). REQ-SUP-001 replaced by REQ-SUP-001..011 (DRAFT).
- 2026-12-15 09:29 UTC: Owner approved the BRD, rules and supplier tables (decision card "Approve, build all in PR 48").

## Screens and rule alignment (2026-12-18)
- `/suppliers`: same list and drawers as customers, plus TDS section, reverse charge and MSME on the supplier form. TDS sections can be imported and the TDS Payable ledger set from the form when missing.
- Form rules: a TDS section needs a PAN (from the GSTIN or typed); MSME type and Udyam number go together; the main billing address state must match the GSTIN state. A hint explains section 43B(h) for Micro/Small suppliers; Medium is not covered.
- Category notes shown on the form: unregistered and composition suppliers = no GST and no ITC on bills; SEZ = IGST; overseas suppliers cannot be billed yet.
- Backend aligned: PAN holder-type check, bank account 9–18 digits, customer address/contact validators same as supplier's, search also matches PAN.
