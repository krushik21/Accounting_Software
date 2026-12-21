# Sales Management – Module BRD

**Module code:** SAL
**Module status:** APPROVED (2026-12-16)
**Last updated:** 2026-12-16

## Architecture & Scope (ADR-017)
- **App-only (PostgreSQL):** Sales Orders (`SO-XXXX`), Delivery Notes (`DLN-XXXX`), Sales Returns (`SRET-XXXX`), and Stock Ledger (`stock_ledger_entries`) live in Main Backend only.
- **Synced to ERPNext (Accounting Engine Only, `update_stock: 0`):** Sales Invoices (`SINV-XXXX`) and Credit Notes (`CN-XXXX`, `is_return: 1`) create Draft (`docstatus: 0`) in ERPNext on creation to return exact GST/totals, and flip to Submitted (`docstatus: 1`) on Submit. Customer Payments (`REC-XXXX`) sync to ERPNext `Payment Entry` (`Receive`) on Submit.

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-SAL-001 | Sales Order | Create, submit, and cancel Sales Orders (`SO-XXXX`) in our app only (`ADR-017`) | APPROVED |
| REQ-SAL-002 | Delivery Note | Create and submit Delivery Notes (`DLN-XXXX`) against SO or direct; deducts local stock in our app only (`ADR-017`) | APPROVED |
| REQ-SAL-003 | Sales Return | Return goods (`SRET-XXXX`) against a submitted Delivery Note; adds local stock back in our app only (`ADR-017`) | APPROVED |
| REQ-SAL-004 | Sales Invoice | Create Draft in our DB + ERPNext (`docstatus: 0`) with GST & Credit Limit check, then Submit (`docstatus: 1`) marking Customer & Items `isUsed` | APPROVED |
| REQ-SAL-005 | Credit Note | Create Draft in our DB + ERPNext (`is_return: 1`, `docstatus: 0`) against submitted Sales Invoice, then Submit (`docstatus: 1`) | APPROVED |
| REQ-SAL-006 | Customer Payment | Receive payment from customer (`REC-XXXX`) against one or more Sales Invoices; synced to ERPNext `Payment Entry` (`Receive`) | APPROVED |
| REQ-SAL-007 | Stock & Sync | Local stock updates on Delivery/Return + outbox retry-sync for Sales Invoices, Credit Notes, and Customer Payments | APPROVED |

## Tax rules (2026-12-18, see `docs/BRD/TAX_FLOW_AUDIT.md`)
- Place of supply is the customer's primary shipping address state, else billing; same state = CGST+SGST, otherwise IGST. SEZ customers are charged IGST.
- Overseas customers: zero-rated export under LUT, no GST; blocked when the company LUT number is empty. `placeOfSupply` and `isExport` are stored on the invoice.
- Customer receipts: each allocation may carry `tdsAmount` (TDS the customer deducted). `amount` is the cash received; cash + TDS settle the invoice; booked to TDS Receivable. Credit notes copy place of supply and export flag from the invoice.

## Delivery and invoice matching, stock and payment safety (2026-12-18)
- A delivery note against a sales order must be for the same customer; every line picks a sales-order line with the same item and unit and may not exceed ordered − delivered − qty on other draft deliveries (company setting `deliveryQtyTolerancePercent`, default 0, max 20, allows small over-delivery). Partial deliveries leave the order `PARTIALLY_DELIVERED`. Submit re-checks with an atomic increment.
- A sales invoice line linked to a delivery-note line may not exceed the delivered qty minus qty already invoiced (returns do not reduce it; a credit note settles returned goods); linked only to a sales-order line, the ordered qty. `billQtyTolerancePercent` applies. Quantity is reserved at create (drafts count) and given back if the accounting engine refuses the invoice.
- Stock-reducing submits (delivery note, purchase return) lock the item+warehouse, so two submitted at once cannot both take the last unit. `negativeStockAllowed` (company setting, default no, now editable through the settings API) lets a delivery or purchase return go below zero.
- Payments and receipts reduce the invoice outstanding with an atomic update and are refused if that would go below zero, so two payments submitted at once cannot both settle the same invoice.

## Credit note quantity limit (2026-12-18)
- All credit notes against one invoice line together may not exceed the invoiced qty (`creditedQty` on the line, drafts counted, reserved atomically; given back if the accounting engine refuses the note).

## Cancelling (2026-12-18, ADR-010)
- `POST /sales-orders|delivery-notes|sales-returns/:id/cancel` with a mandatory `reason`. A submitted delivery note can be cancelled only when no active sales return and no invoice refer to it; it puts the goods back in stock and gives back the sales-order delivered qty. A submitted sales return takes its goods out of stock again (they must still be there). The books lock (`booksLockedUntil`) applies to creating and cancelling any document.
- `POST /sales-invoices|credit-notes|customer-payments/:id/cancel` with a mandatory `reason`. Invoice: same day only, no payment, no note, books open. Note: restores the invoice balance and note quantity. Payment: restores the invoice balance. A synced document is cancelled in ERPNext through the outbox; one cancelled before it ever synced is skipped.
- A sales invoice or credit note draft is kept only if accounting (ERPNext) has priced it: its GST and total on the draft are accounting's, not our estimate. If the party, item, unit or payment terms are not yet set up in accounting, or accounting is unreachable or refuses, the draft is not kept (quantity given back) and the user sees the reason and tries again. A draft that accounting has not confirmed (sync status not SUCCESS) cannot be submitted. (2026-12-21)
- **Delete a draft (sales invoice, credit note, owner decision 2026-12-21):** only while the status is DRAFT (`DELETE /sales-invoices, credit-notes/{id}`). Accounting's draft is hard-deleted first (a posted document is refused); if that fails nothing changes here. Our row is kept with status DELETED (with `deletedAt` and `deletedById`) so the number is never reused and history stays; it is hidden from lists, and no report counts it. Quantity it reserved is given back, and a deleted credit note no longer blocks the same supplier bill number or cancelling its invoice. A submitted document is cancelled, not deleted.
- **Delete a draft (sales order, delivery note, sales return; owner decision 2026-12-21):** only while DRAFT (`DELETE /sales-orders/{id}`, `/delivery-notes/{id}`, `/sales-returns/{id}`). These live only in our system, and a draft holds no stock and no ordered/delivered/returned quantity (those move at Submit), so the row is simply kept as DELETED (with `deletedAt`, `deletedById`), hidden from lists, number never reused, and it no longer counts as an open draft when cancelling its order or delivery. A submitted one is cancelled, not deleted.
- **Stock when delivering (owner decision 2026-12-21):** a sales order never checks stock (an order is a promise; goods may arrive later), but its lines show "In stock: N" (all warehouses) and a hint when the order is for more. A delivery note is the real dispatch, so the form shows the stock of the chosen warehouse per line, refuses a line above it, and the backend refuses to save the draft when the lines of one item together exceed the warehouse stock, unless "negative stock allowed" is on in settings. Submit checks again (another delivery may have taken the stock). The message names the item and warehouse. Draft deliveries do not reserve stock, so two drafts may each fit but only one can be submitted.
