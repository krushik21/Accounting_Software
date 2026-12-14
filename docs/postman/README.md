# ERPNext API Automation: Postman collection

`ERPNext_API_Automation.postman_collection.json` is the owner's Postman collection of 496 requests. It calls ERPNext's REST API directly and covers company and master setup, and the purchase, sales, payment, subcontracting, journal, period-closing and report flows.

It is reference and test material for the ERPNext side. It is not the contract of our own APIs (Main Backend `/api`, Wrapper `/api/v1`), and the app's `frontend/` and `backend/` must still never call ERPNext directly.

## Import and set up
1. Postman → **Import** → pick this file.
2. Create a **local Postman environment** (not saved in this repo) with:
   - `base_url`, e.g. `http://localhost:8080` (the dev site `accounting.localhost`);
   - `api_key` and `api_secret` for an ERPNext API user.
3. Requests send `Authorization: token {{api_key}}:{{api_secret}}`.

**Never commit real keys.** Keep `api_key` and `api_secret` in the environment's *current value* only, and don't export an environment that holds them into the repo. All collection variables in the committed file are empty.

## Data in this file
Request bodies, saved example responses and the pre-request script defaults hold **test data only**: sample GSTINs, PANs, phone numbers, and `@example.com` / `@yopmail.com` addresses. There are no credentials. Checked on 2026-12-14: no non-empty key, secret, password, token or cookie values, and no tokens in literal text.

## How the collection works
- One collection-level pre-request script runs before every request. For each request it fills inputs from collection variables `<prefix>_<field>`:
  - an empty value uses the built-in default;
  - your own value is used as given;
  - `-` drops an optional field.
  It then rebuilds the JSON body.
- **Company context:** `ctx_company`, which defaults to `test`, and `ctx_abbr`, read from the company. Accounts and warehouses are referenced as `<name> - {{ctx_abbr}}`.
- **Request pattern:** every master or document follows **Check Existing** (`GET /api/resource/<DocType>?filters=…`) → **Create (only if missing)** (`POST /api/v2/document/<DocType>`) → **Get** → optional **Update** (`PUT`, skipped when the `*_update_*` variables are empty) → **Verify**. Tests save the created name into `*_out_name` variables for later requests.
- **APIs used:** Frappe v2 document API (`/api/v2/document/...`), v1 resource API for filtered lists, and `frappe.client.insert_many` / `bulk_update` for the "Insert Many API" folders.

## Folders (496 requests)
| Folder | Contents |
|---|---|
| Company | Individual (14): connection check, Company meta, Global Defaults, list/check/create/update/verify Company, then read its accounts, warehouses, cost centers, addresses and fiscal years. Insert Many (3). |
| Customer / Supplier | Individual (9 each): party, address, contact, bank account. Insert Many (3 each). |
| **Masters** (13 subfolders) | See below. |
| Item | Individual (7) and Insert Many (3). |
| Purchase Order → Purchase Receipt → Purchase Return → Purchase Invoice → Debit Note | Individual (10–11 each) and Insert Many (5–6 each). |
| Sales Order → Delivery Note → Sales Return → Sales Invoice → Credit Note | Same structure. |
| Payment Entry | Pay (Supplier) and Receive (Customer), each with Individual and Insert Many. |
| Subcontracting Outsourced / Inward | Individual (22 / 32), Insert Many (6), Returns (7). |
| Stock Entry | Empty (0 requests). |
| Journal Entry | Individual (8) and Insert Many (3). |
| Payment Reconciliation (4), Cancel and Amend (5), Period Closing (8) | |
| Accounting Reports | Party Ledger, Receivables and Payables, Financial Statements, Registers and Profit, Cross-checks, Report Tools. |

## Masters folder (default setup)
Shown in folder order. "Status in our ERPNext" was checked on 2026-12-14 18:05 IST: after the first-time setup, with no company existing right then.

| # | Master | DocType / endpoint | Key payload | Default values | Status in our ERPNext |
|---|---|---|---|---|---|
| 1 | Payment Term | `Payment Term` | payment_term_name, invoice_portion 100, due_date_based_on "Day(s) after invoice date", credit_days | Net 30 Days, 30 days | **Missing** |
| 1b | Payment Terms Template | `Payment Terms Template` | template_name, terms[ {payment_term, invoice_portion 100, credit_days} ] | Net 30 Days | **Missing**, needs 1 |
| 2 | Bank | `Bank` | bank_name (update: swift_number, website) | HDFC Bank | **Missing** |
| 2b | Company bank ledger | `Account` | account_name, company, parent_account "Bank Accounts - ABBR", account_type Bank, INR, is_group 0 | HDFC Bank | **Missing**, needs the company. Note: this is a GL *Account*, not a `Bank Account` record. |
| 3 | Customer Group | `Customer Group` | customer_group_name, parent "All Customer Groups" | Commercial | Exists (from setup fixtures) |
| 4 | Supplier Group | `Supplier Group` | supplier_group_name, parent "All Supplier Groups" | Raw Material | Exists |
| 5 | Territory | `Territory` | territory_name, parent "All Territories" | India | Exists |
| 6 | Item Group | `Item Group` | item_group_name, parent "All Item Groups" | Raw Material | Exists (Products and Services too) |
| 7 | UOM | `UOM` | uom_name, must_be_whole_number, enabled | Kg | Exists (Meter and Nos too) |
| 8 | Warehouse | `Warehouse` | warehouse_name, company, parent "All Warehouses - ABBR" | Stores | Created with the company (Stores - ABBR) |
| 9 | Company Address | `Address` | title, type Billing, line1, city, state/gst_state, India, pincode, gstin, gst_category, is_your_company_address 1, links → Company | Surat sample | Our Wrapper already creates this during company setup, so **don't run it**: it would make a duplicate. |
| 10 | Supplier Address (GST) | `Address` linked to Supplier | same fields, links → Supplier | sample supplier in Surat | Needs a Supplier first |
| 11 | Tax Templates | (folder is **empty**, 0 requests) | | | India Compliance already creates them per company: Sales/Purchase "Output/Input GST In-state/Out-state (+RCM)" and Item Tax "GST 5/12/18/28%, Nil-Rated, Exempted, Non-GST". 5 Tax Categories exist. |
| 12 | Subcontracting Setup (40) | `Item` ×4, `Warehouse` ×2, `BOM` ×2 (create + submit), `Subcontracting BOM` ×2 | service item (HSN 998821), outsourced and inward finished goods (HSN 52081110), customer-provided yarn (HSN 52051110), job-worker and customer warehouses, BOMs (12 Kg yarn → 100 m fabric) | Textile samples, GST 5% | Missing. These are business data, not basic setup. |
| 13 | Dependency Checks (18) | read-only GETs | Check that each flow's prerequisites exist (customer group, supplier group, item group, submitted PO/PR/PI/SO/DN/SI…) | | — |

Also already present from setup: Price Lists "Standard Buying" and "Standard Selling", Modes of Payment (Cash, Bank Draft, Wire Transfer…), 2 Letter Heads, Fiscal Year 2026-2027. Not present and not covered by the collection: `Bank Account` (party/company bank account record), Terms and Conditions, Tax Category changes.

## Dependencies
- Company → (abbreviation) → bank ledger, warehouses, company address, item defaults, BOMs.
- Payment Term → Payment Terms Template → used by PO/SO (`payment_terms_template`).
- Bank → Bank Account (in Customer/Supplier folders) and the bank ledger.
- Groups, Territory and UOM → Customer, Supplier and Item.
- Supplier → Supplier Address (GST). Items → BOM → Subcontracting BOM.

## What our backend would still need to add as "default masters"
Only these are actually missing after our company setup:
1. Payment Term + Payment Terms Template (e.g. Net 30)
2. Bank + company bank ledger account (under "Bank Accounts - ABBR"), and optionally a `Bank Account` record linking the bank, ledger and company.

Everything else in Masters either exists already from ERPNext/India Compliance setup or is business data: items, BOMs, suppliers.
