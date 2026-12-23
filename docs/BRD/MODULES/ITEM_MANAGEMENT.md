# Item Management – Module BRD

**Module code:** ITM
**Module status:** FIRST RELEASE. Requirements REQ-ITM-001..010 (and REQ-ITM-011, 06:23 UTC), the rules in §6 and the tables in DATABASE_DESIGN §2.6 **APPROVED** by the owner on 2026-12-15 06:05 UTC (decision card "Approve, build all in PR 47"). Written from the owner's answers (decision cards, 05:22–06:05 UTC).
**Last updated:** 2026-12-15

> Every requirement carries an ID `REQ-ITM-NNN` and a BRD status. Anything not decided by the owner is labelled **DRAFT** or **ASSUMPTION**.

## 1. Plain-language summary
An **item** is anything the company buys or sells: fabric, yarn, ready-made garments, and charges such as freight or packing. Each item has a code, a name, a group, the unit its stock is counted in (metre, kg, piece), its HSN code (the government's product code that decides the GST rate), and a standard buying and selling price.

Products that come in colours, designs or sizes are kept as one **main item** with **variants** (e.g. "Cotton Shirt" with Red/Blue × S/M/L). Each variant is a real item with its own code, stock and price; the main item only groups them.

Following ADR-017, items are saved in our PostgreSQL and sent to ERPNext only as **non-stock** items (for invoices and GST). Stock, units conversions, prices and lots live only in our app.

## 2. Business objective
- One clean item list used by purchase, sales, stock and GST.
- The GST rate on every bill comes from the item's HSN code automatically, including price-based rates (garments) and future rate changes, with one edit per HSN instead of per item.
- Roll-based buying (roll lengths vary) and metre/kg/piece selling work without wrong stock figures.

## 3. Scope
**In:** goods items, service (charge) items, variant options and values, main items and variants, stock unit + other units, HSN/SAC codes with dated GST rate lists, standard buying/selling price, lot-tracking switch, edit/disable rules, sync to ERPNext with status and retry.

**Out (release 1, DRAFT):** price lists per customer type (owner chose one price of each, 05:49 UTC; can be added later), bulk import from Excel (Postman shows `insert_many`; to be asked later), barcodes, images, minimum order qty / safety stock / lead time / reorder levels (stock module), stock quantities and opening stock (stock module, Q-027), manufacturing/BOM (no production in release 1), fixed assets.

## 4. User roles and permissions
Admins only (release 1, as in AUTH). Every create/edit/disable is written to the application log with the admin's id.

## 5. Functional requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-ITM-001 | Goods items | An admin creates, edits, lists, searches and disables goods items: code (typed by the admin), name, description, item group, stock unit, HSN code, can be bought / can be sold. | APPROVED |
| REQ-ITM-002 | Service (charge) items | An admin creates service items such as Freight, Packing, Cartage: no stock, SAC code (starts with 99) and GST from the SAC rate list, used as lines on bills. | APPROVED |
| REQ-ITM-003 | Variant options | Admin-defined options with their values and short forms (e.g. Colour: Red = RED). Colour, Size and Design are created ready to use; the admin adds more (Width, GSM, Count…). An option may be a number range (from, to, step), e.g. Width 44–60 step 2. | APPROVED |
| REQ-ITM-004 | Main items and variants | A main item lists which options it uses. The admin creates variants by choosing values (one or all combinations). Variant code = main code + value short forms (SHIRT-CTN-RED-M); variant name = main name + values. Variants take group, unit, HSN, type, lot switch and units from the main item; each has its own prices. Only variants go on bills, never the main item. | APPROVED |
| REQ-ITM-005 | Units | Each item has one stock unit (metre, kg, piece…). Extra units can be added for buying/selling, either with a fixed conversion (1 Box = 10 Piece) or marked "varies" (Roll: the actual metres are entered on each receipt or delivery). | APPROVED |
| REQ-ITM-006 | HSN/SAC codes and GST rates | An admin keeps HSN/SAC codes with a dated GST rate list: each row has a from-date, an optional price band (e.g. up to ₹2,500 per piece = 5%, above = 18%), the GST rate and the GST treatment (Taxable, Nil-Rated, Exempt, Non-GST). Items take their GST from their HSN code automatically; no per-item override (owner, 05:25 UTC). Adding a rate row re-applies it to all items with that code. | APPROVED |
| REQ-ITM-007 | Standard prices | Each item/variant may store one standard selling and one standard buying rate, **before GST**. They fill in on orders and bills and can be changed there. Kept in our app only. | APPROVED |
| REQ-ITM-008 | Lot tracking switch | Each goods item has a "track lots" switch. For those items, receipts and deliveries record a lot/roll number (built with the stock module). | APPROVED |
| REQ-ITM-009 | Edit and disable rules | Code never changes. Once an item is used on any document: stock unit, type (goods/service), variant options and lot switch lock. Name, description, group, HSN, prices, buy/sell flags stay editable. To change a locked field, disable the item and create a new one. Disabling a main item disables its variants. Disabled items stay in history and cannot be picked on new documents. | APPROVED |
| REQ-ITM-011 | Shared HSN/SAC list | The official HSN/SAC list (code + description) is copied once from ERPNext (India Compliance's GST HSN Code list) into one shared table for all companies, by an import call that is safe to repeat. A search API finds codes by digits or words. When the admin adds an HSN/SAC code with its GST rates, the code is picked from this list and its description fills in. GST rates are not taken from the list: they stay in our HSN rate rows (REQ-ITM-006). | APPROVED |
| REQ-ITM-010 | Sync to ERPNext | Every item change is queued in the sync outbox (ADR-007) and sent to ERPNext by the worker as a non-stock item with its GST rows; the item shows its sync status and an admin can retry a failed sync. | APPROVED |

## 6. Business rules (APPROVED 2026-12-15 06:05 UTC with the BRD)
1. **Codes:** typed by the admin for main and plain items (owner, 05:25 UTC); upper-case letters, digits and `-`, max 40 characters (ERPNext item code limit is 140; we keep it short for print). Unique per company. Variant codes are generated and cannot be typed.
2. **HSN digits:** at least 6 digits, 6 or 8 (owner, Q-028, 06:05 UTC). Goods codes must not start with 99; service codes (SAC) must start with 99.
3. **GST from HSN only** (owner). Rate rows of one HSN may not overlap: the same from-date + price band cannot appear twice, and price bands on one date must not overlap. The ERPNext doc warns that overlapping rows make the chosen rate unpredictable.
4. **Price bands** use the net (before-GST) rate per stock unit, as ERPNext's minimum/maximum net rate does; this matches the owner's "prices before GST" answer and the GST rule for garments (value up to ₹2,500 per piece).
5. **Current GST rates (GST 2.0, from 22 Sep 2025):** most fabrics and yarns 5%, garments 5% up to ₹2,500 per piece and 18% above. The rate list must use these; ERPNext's old 12% and 28% templates are left unused.
6. **Variants:** a main item's option list can change only until its first variant exists. A variant's option values never change (create another variant instead). A main item without variants cannot be used on bills.
7. **Units:** the stock unit must be one of our UOM list entries (REQ-MST-005). A "whole number only" unit (Piece, Roll) rejects fractions. A fixed conversion is > 0 and up to 6 decimals.
8. **Service items** have no stock, no lots and no variants; stock unit defaults to "Nos" (ASSUMPTION: needed because ERPNext requires a unit).
9. **Disable** is the only removal; items are never deleted.

## 7. Workflow
1. (Once) Admin runs "create default options" → Colour, Size, Design exist.
2. Admin adds HSN/SAC codes used by the business with their rate rows.
3. Admin creates an item (plain, main item with options, or service).
4. For a main item, admin creates its variants.
5. Each save queues a sync job; the worker sends options and items to ERPNext; the record shows SUCCESS or the error, and the admin can retry.

## 8. Input fields
**Item:** item_code*, item_name*, description, item_type* (GOODS / SERVICE), item_group*, stock_unit*, hsn_code*, can_buy (default yes), can_sell (default yes), has_variants, options (for a main item), extra units [unit, conversion or "varies"], standard_selling_rate, standard_buying_rate, track_lots.
**Variant creation:** main item, list of value combinations or "all combinations"; optional prices per variant (default: main item's prices).
**Option:** name*, values [value*, short form*], or numeric (from*, to*, step*).
**HSN code:** code*, description*, kind (GOODS / SERVICE, from the code); **rate row:** valid_from*, min_net_rate, max_net_rate, gst_rate* (0, 5, 18, 40), gst_treatment* (TAXABLE, NIL_RATED, EXEMPT, NON_GST).

## 9. Output fields
All inputs plus: id, variant_of, variant values, generated code/name, is_used, is_active, the GST rate that applies today, erp_name, sync_status, sync_error, created/updated by and at.

## 10. Field validations
Required fields above; code format and uniqueness; HSN digits and goods/service prefix; unit and group must be active entries of the right list; rate ≥ 0 with 2 decimals; gst_rate in the allowed list; Taxable needs rate > 0, Nil/Exempt/Non-GST need rate 0; max_net_rate > min_net_rate; option value short forms unique within an option, letters/digits only, max 10 characters.

## 11. Status management
Items, options and HSN codes: **Active / Disabled**. Sync status per record: PENDING → PROCESSING → SUCCESS, or RETRY_REQUIRED / FAILED (ADR-007).

## 12. Business scenarios
- Fabric "Cotton Poplin 58in", stock unit Metre, extra unit Roll (varies), HSN 520812, 5%.
- Garment main item "Cotton Shirt" with Colour × Size → 6 variants; HSN 620520 with rows 5% up to ₹2,500 and 18% above.
- Yarn "Polyester 30s" in kg, HSN 540233 at 5%.
- Service "Freight" SAC 996511 at 5% or 18% (as the admin enters it).
- GST rate change: admin adds a row "from 01-04-2027, 12%" to an HSN; all its items get the new row; bills dated before still use the old rate.

## 13. Error scenarios
Duplicate code; HSN missing or wrong digits; unit or group disabled; editing a locked field after use; adding a variant with an existing combination; using a main item on a bill; overlapping rate rows; ERPNext unreachable (sync RETRY_REQUIRED, retried automatically); ERPNext rejects (FAILED with the reason, admin retry after fixing); the GST template for a rate missing in ERPNext (FAILED: "GST template for 40% not found").

## 14. Accounting impact
None on its own. Items carry the GST rows ERPNext uses on invoices. Income and expense ledgers come from the company defaults (no per-item ledger in release 1, DRAFT).

## 15. Inventory impact
Stock unit, units, lot switch and goods/service type are used by the stock module (our app only). ERPNext keeps no stock for items (non-stock, ADR-017).

## 16. GST impact
HSN/SAC on every item (printed on invoices, HSN summary in GSTR-1). GST rate and treatment from the HSN rate list, by bill date and net rate. Treatment decides the GSTR-1 section (nil/exempt/non-GST) and e-invoice need (India Compliance).

## 17. Database requirements (PostgreSQL)
See [DATABASE_DESIGN.md §2.6](../../DATABASE/DATABASE_DESIGN.md) (DRAFT): `items`, `item_units`, `item_attributes`, `item_attribute_values`, `item_attribute_links`, `hsn_codes`, `hsn_tax_rates`. Standard sync columns, disable instead of delete.

## 18. API requirements (NestJS Main Backend, all documented in Swagger with every success and error response, REQ-API-003)
| Method | Path | Purpose |
|---|---|---|
| POST | /item-attributes/defaults | Create Colour, Size, Design (safe to repeat) |
| GET / POST | /item-attributes | List / create options |
| GET / PATCH | /item-attributes/:id | Read / add values, rename value text, disable |
| POST | /hsn-catalog/import | Copy the official HSN/SAC list from accounting (safe to repeat) |
| GET | /hsn-catalog | Search the shared list (digits or words, paged) |
| GET / POST | /hsn-codes | List / add HSN/SAC codes (picked from the shared list) |
| GET / PATCH | /hsn-codes/:id | Read / edit description, disable |
| POST | /hsn-codes/:id/rates | Add a dated rate row (re-syncs the code's items) |
| GET / POST | /items | List (filters: search, group, type, active, main/variant, sync status) / create |
| GET / PATCH | /items/:id | Read / edit (lock rules) |
| POST | /items/:id/variants | Create variants from value combinations |
| POST | /items/:id/disable, /items/:id/enable | Disable / enable |
| (existing) | /sync-jobs, retry | See and retry sync jobs |

## 19. ERPNext integration (Wrapper; calls follow the owner's Postman collection style)
**Analysed:** the Item folder of `docs/postman/ERPNext_API_Automation.postman_collection.json` (owner request 2026-12-15 05:58 UTC).
- **What it does:** check by item code (`GET /api/resource/Item?filters=[["item_code","=",…]]`), create (`POST /api/v2/document/Item`), update (`PUT /api/v2/document/Item/<code>`), bulk create (`frappe.client.insert_many`), item metadata. Payload fields: item_code, item_name, item_group, stock_uom, description, gst_hsn_code, is_stock_item, is_purchase_item, is_sales_item, purchase_uom, sales_uom, uoms[uom, conversion_factor], standard_rate, weight_per_unit, weight_uom, min_order_qty, safety_stock, lead_time_days, country_of_origin, item_defaults[company, default_warehouse], taxes[item_tax_template]. Item Group and UOM: check then create.
- **What we send (ADR-017):** item_code, item_name, description, item_group, stock_uom, gst_hsn_code, is_stock_item = 0, include_item_in_manufacturing = 0, is_purchase_item, is_sales_item, disabled, taxes[item_tax_template, valid_from, minimum_net_rate, maximum_net_rate]. Main items: has_variants = 1, variant_based_on = "Item Attribute", attributes[attribute]. Variants: variant_of, attributes[attribute, attribute_value].
- **What we do not send:** default warehouse, uoms/purchase_uom/sales_uom, standard_rate (prices stay in our app; invoices carry their own rate), weight, min order, safety stock, lead time, batch settings. How invoices pass a non-stock unit such as Roll is decided in the invoice modules (DRAFT: invoices send quantities in the stock unit).
- **New calls (not in the collection):** Item Attribute check/create/update (attribute_name, numeric_values, from_range, to_range, increment, item_attribute_values[attribute_value, abbr]); GST HSN Code check (India Compliance ships the official list; create if missing with description); Item Tax Template lookup by India Compliance fields gst_rate + gst_treatment for the company.
- **Order:** options before main items, main items before variants, HSN before items; a failed parent keeps the child job waiting (RETRY_REQUIRED).
- Rate rows: one ERPNext tax row per HSN rate row (blank tax category, so it applies to in-state and out-of-state).

## 20. Acceptance criteria
1. Creating each scenario in §12 through Swagger saves it and shows SUCCESS after sync, and the item appears in ERPNext as non-stock with the right HSN and tax rows.
2. Variants appear in ERPNext under their main item with the generated codes.
3. Adding a rate row to an HSN updates the tax rows of all its items in ERPNext.
4. Locked fields are refused once an item is used (tested with the usage hook).
5. Every endpoint shows all its success and error responses in Swagger.
6. Unit tests for rules, sync handlers and Wrapper calls; CI green; iMac test against the real ERPNext.

## 21. Dependencies
Company setup (COM), item groups and units (REQ-MST-005), sync outbox (ADR-007), India Compliance GST templates and HSN list (ADR-005).

## 22. Pending clarifications
- Q-028 answered: at least 6 digits (owner, 2026-12-15 06:05 UTC).
- Later: bulk import, more price lists, barcodes/images, item-wise income/expense ledgers.

## 23. Checked against the official documentation (owner rule 2026-12-14; owner asked again 2026-12-15 05:59 UTC)
- ERPNext [Item](https://docs.frappe.io/erpnext/item.md): fields for stock, units, serial/batch, defaults, taxes, purchase/sales details. Added: the list of fields we deliberately leave out (§3, §19); "Maintain Stock" off for all items (ADR-017).
- ERPNext [Item Variants](https://docs.frappe.io/erpnext/item-variants.md): the main item (template) can never be used on a transaction; variant code = template code + value abbreviations; Item Variant Settings copies fields from template to variants. Added: REQ-ITM-004 rules, "main item never on bills", generated codes.
- ERPNext [Item Attribute](https://docs.frappe.io/erpnext/item-attribute.md): values need an abbreviation; numeric options with range and increment. Added: short forms and numeric ranges in REQ-ITM-003.
- ERPNext [Item Tax Template](https://docs.frappe.io/erpnext/item-tax-template.md): item tax rows have tax category, valid from and min/max net rate; item rows override item group; avoid overlapping validity. Added: dated rows and price bands (REQ-ITM-006), the no-overlap rule (§6.3).
- ERPNext [Selling in different UOM](https://docs.frappe.io/erpnext/selling-in-different-uom) and [Purchasing in different unit](https://docs.frappe.io/erpnext/purchasing-in-different-unit): conversion factors per item. Added: fixed vs "varies" units in REQ-ITM-005, kept in our app.
- ERPNext UOM, Item Group, Item Price, Batch pages: nothing new; units and groups are in REQ-MST-005, prices and lots stay in our app.
- India Compliance [Update taxes for items](https://india-compliance-docs.pages.dev/blog/posts/update-taxes-for-items): rates kept on the GST HSN Code with Valid From rows and pushed to all its items; GST rates revised under GST 2.0. Added: HSN-based rates with one edit per HSN (REQ-ITM-006).
- India Compliance [GST treatment of item tax templates](https://india-compliance-docs.pages.dev/blog/posts/post3): Taxable / Nil-Rated / Exempt / Non-GST on the template decides GSTR-1 section and e-invoice. Added: gst_treatment on each rate row.
- India Compliance [GST setup](https://docs.indiacompliance.app/docs/configuration/gst_setup): HSN on items, HSN validation digits. Added: Q-028 (answered: at least 6).
- Government notice on GST 2.0 rates (22 Sep 2025, [PIB](https://pib.gov.in/FactsheetDetails.aspx?Id=150293)): textiles mostly 5%, garments above ₹2,500 at 18%. Added: §6.5 and the price-band example.

## Rules chosen while building (APPROVED by the owner 2026-12-15 06:35 UTC, "ok", before merging PR 47)
1. An option with no values yet (e.g. Design right after "create defaults") is not sent to accounting until it gets its first value; it shows SUCCESS with no ERPNext name until then.
2. Changing a main item's name renames its variants ("Cotton Shirt FS - Red - M"); group, unit, HSN, description, buy/sell, lots and extra units on a main item are copied to all its variants and each is re-sent.
3. Up to 500 variants per call; combinations that already exist are skipped and listed.
4. Price bands include both ends, so the higher band starts just above the lower one (0–2,500 at 5%, 2,500.01 and above at 18%).
5. In accounting, each rate row uses the company's India Compliance item tax template with the same GST rate and treatment. Only rates that have a template can be chosen (0, 5, 18, and 12/28 for old dates; owner, 2026-12-23). If the company has no such template, the item sync FAILS with that message and the admin retries after creating it.
6. A variant (or an item using an option) waits until its main item and options are in accounting; meanwhile it shows RETRY_REQUIRED with "Waiting for … to reach accounting" and is retried automatically.
7. Editing an HSN description re-sends its items (the description is stored on the ERPNext GST HSN Code only when the code is missing there).
8. Allowed GST rates on a row: 0, 5, 18, 40 (as in §8). Old 12% / 28% templates in ERPNext are left unused.
9. Shared HSN list (REQ-ITM-011): it keeps every code ERPNext has (2 to 8 digits, chapters included, so searches show the headings), but only 6- or 8-digit codes can be added for items (Q-028). Once the list is imported, a code must be in it; before the import, codes can still be typed with a description. The import reads 500 codes per page and updates descriptions that changed.
10. HSN/SAC codes with their GST rate rows are shared by all companies (ADR-018, owner 06:27 UTC): GST law is the same everywhere, so a rate row added once applies to the items of every company. Items, units, options and values stay per company.

## Built (2026-12-15, PR 47)
- Database: migration `20261215100000_items` (7 tables, checks for codes, HSN digits, treatment vs rate, bands, unit conversions, service rules).
- Main Backend: `/api/item-attributes`, `/api/hsn-codes`, `/api/items` (§18), every response documented in Swagger; sync handlers ITEM_ATTRIBUTE and ITEM on the outbox.
- Wrapper: `PUT /api/v1/item-attributes/:ref` (Item Attribute) and `PUT /api/v1/items/:ref` (Item, non-stock, HSN, GST rows; GST HSN Code created if missing). Check-before-create, writes only what differs.
- Tests: unit tests for the rules and Wrapper calls, end-to-end tests against PostgreSQL.
- Shared HSN/SAC list (REQ-ITM-011): migration `20261215110000_hsn_catalog`, `/api/hsn-catalog` (search) and `/api/hsn-catalog/import`; Wrapper `GET /api/v1/hsn-codes?start=&limit=` reads ERPNext's GST HSN Code list in pages.
- Still to do: test on the iMac against the real ERPNext (steps in the PR).

## History
- 2026-12-14: placeholder; one-line DRAFT REQ-ITM-001 "Create and maintain items".
- 2026-12-15: Owner answers (decision cards): mix of fabric, yarn and garments (05:22); variants under one main item (05:23); buy/sell in different units, roll length varies (05:23); codes typed by admin (05:25); GST from HSN automatically (05:25); service items for charges (05:28); one standard selling and buying price (05:49); prices before GST (05:50); asked for more questions before the draft (05:55); options admin-defined starting with Colour, Size, Design (05:55); lot tracking switch on items (05:55); lock key fields once used (05:56). Postman Item folder analysed (05:58 request) and docs checked (05:59 request). REQ-ITM-001 replaced by REQ-ITM-001..010 (DRAFT).
- 2026-12-15 06:27 UTC: Owner set the standing rule for shared reference tables (ADR-018). HSN/SAC codes and GST rate rows became global (were per company); items, units, options stay per company.
- 2026-12-15 06:23 UTC: Owner asked for a shared HSN/SAC list fetched from ERPNext to pick from, for all companies; approved by decision card ("Yes, add it to PR 47"). Added REQ-ITM-011 (APPROVED).
- 2026-12-15 06:05 UTC: Owner approved the whole draft (REQ-ITM-001..010, rules, tables) and asked for the full module in PR 47.
