# Customer Management – Module BRD

**Module code:** CUS
**Module status:** APPROVED (2026-12-16)
**Last updated:** 2026-12-16

## Scope & Rules
- **Code:** Auto-generated (`CUST-0001`, `CUST-0002`, ...), unique per company, never editable.
- **Name:** Unique per company (case-insensitive), 2–140 chars.
- **Type:** `COMPANY`, `INDIVIDUAL`, `PARTNERSHIP`, `PROPRIETORSHIP`.
- **Group & Territory:** `customerGroupId` (`CUSTOMER_GROUP`, defaults to `CompanySettings.defaultCustomerGroupId` if omitted) and `territoryId` (`TERRITORY`, defaults to `CompanySettings.defaultTerritoryId` if omitted).
- **GST & PAN:** Reuses shared party rules (`common/party/party-rules.ts`): GSTIN required for registered categories (`REGISTERED_REGULAR`, `REGISTERED_COMPOSITION`, `SEZ`, `UIN_HOLDERS`, `DEEMED_EXPORT`, `TAX_DEDUCTOR`) and forbidden for `UNREGISTERED` / `OVERSEAS`; PAN auto-extracted from GSTIN or typed.
- **Addresses & Contacts:** Same shared rules as Suppliers (`common/party/*`): 1 active primary `BILLING` address required; optional `SHIPPING` addresses (at most 1 primary); optional contacts (at most 1 primary).
- **Payment Terms & Credit Limit:** Optional `paymentTermsId` (empty = company default) and optional `creditLimit` (INR, `>= 0`, synced to ERPNext `Customer.credit_limits`).
- **Bank Accounts:** Optional customer bank accounts (`customer_bank_accounts`), one default (`isDefault`), synced to ERPNext `Bank Account` (`party_type: "Customer"`).
- **Edit & Disable Rules:** Once `isUsed === true`, `customerType`, `gstCategory`, `gstin`, and `pan` are locked (`409`). Disable/enable toggles `isActive` and `disabled` in ERPNext.
- **Sync:** Outbox jobs (`CUSTOMER`, `CUSTOMER_BANK_ACCOUNT`) via `erpnext-wrapper` using idempotent individual ERPNext calls (`Customer`, `Address`, `Contact`, `Bank Account`).

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-CUS-001 | Customer core | Customers: auto-code (`CUST-XXXX`), name, type, group, territory, GST category, GSTIN, PAN | APPROVED |
| REQ-CUS-002 | Customer addresses | Customer addresses: main billing + extra billing/shipping (shared rule) | APPROVED |
| REQ-CUS-003 | Customer contacts | Customer contacts (shared rule) | APPROVED |
| REQ-CUS-004 | Customer bank accounts | Customer bank accounts, one or more, one default | APPROVED |
| REQ-CUS-005 | Payment terms & credit limit | Payment terms per customer (empty = company default) + optional credit limit | APPROVED |
| REQ-CUS-006 | Edit & disable rules | Lock type/GST/PAN once used; disable/enable customer | APPROVED |
| REQ-CUS-007 | Search & filter | Paginated search by code/name/GSTIN + filters (group, territory, GST category, active, syncStatus) | APPROVED |
| REQ-CUS-008 | Sync to ERPNext | Outbox sync for customers, addresses, contacts, credit limits, and bank accounts + retry-sync | APPROVED |

## Screens and rule alignment (2026-12-18)
- `/customers`: list with search (code, name, GSTIN, PAN), GST-category and active filters, sync status and retry; create/edit in a side drawer (first billing address and main contact are entered with the customer); addresses, contacts and bank accounts are managed from the details drawer.
- Customers have no TDS or TCS fields on purpose: TCS on sale of goods (s.206C(1H)) was omitted from 1 Apr 2025, and TDS a customer deducts is recorded on the receipt, not on the party.
- GST category, GSTIN, PAN, bank account (9–18 digits), mobile and pincode rules are the same as for suppliers. PAN must have a valid holder-type letter (4th character).
- Known gap: an OVERSEAS customer still needs an Indian-style state and 6-digit pincode on the address; export addresses need a separate rule.
