# Purchase Management – Module BRD

**Module code:** PUR
**Module status:** APPROVED (2026-12-16)
**Last updated:** 2026-12-16

## Architecture & Scope (ADR-017)
- **App-only (PostgreSQL):** Purchase Orders (`PO-0001`), Purchase Receipts (`PR-0001`), Purchase Returns (`PRET-0001`), and Stock Ledger (`stock_ledger_entries`) live in Main Backend only.
- **Synced to ERPNext (Accounting Engine Only, `update_stock: 0`):** Purchase Invoices (`PINV-0001`), Debit Notes (`DN-0001`, `is_return: 1`), and Supplier Payments (`PAY-0001`, `Payment Entry`) are saved in PostgreSQL and synced to ERPNext via the Outbox (`ADR-007`).
- **Phase 2 (Pending):** Subcontracting (Outsourced Job Work & Inward Job Work) is tracked as a Phase 2 module (`REQ-SUB-001`, `REQ-SUB-002`).

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-PUR-001 | Purchase Order | Create, update, submit, and cancel Purchase Orders (`PO-XXXX`) in our app only (`ADR-017`) | APPROVED |
| REQ-PUR-002 | Purchase Receipt | Create and submit Purchase Receipts (`PR-XXXX`) against PO or direct; updates local stock balance in our app only (`ADR-017`) | APPROVED |
| REQ-PUR-003 | Purchase Return | Return goods (`PRET-XXXX`) against a submitted Purchase Receipt; reduces local stock balance in our app only (`ADR-017`) | APPROVED |
| REQ-PUR-004 | Purchase Invoice | Create and submit Purchase Invoices (`PINV-XXXX`) with GST (CGST/SGST or IGST), optional TDS, unique `billNo` check, and `isUsed` marking on Supplier & Items; synced to ERPNext (`update_stock: 0`) | APPROVED |
| REQ-PUR-005 | Debit Note | Create and submit Debit Notes (`DN-XXXX`, financial return against submitted Purchase Invoice); synced to ERPNext as `Purchase Invoice` (`is_return: 1`, `update_stock: 0`) | APPROVED |
| REQ-PUR-006 | Supplier Payment | Create and submit Supplier Payments (`PAY-XXXX`) against one or more Purchase Invoices (`Cash`, `Bank Transfer`, `Cheque`, `UPI`); synced to ERPNext `Payment Entry` | APPROVED |
| REQ-PUR-007 | Stock & Sync | Local stock balance query per item/warehouse/lot + outbox retry-sync for Purchase Invoices, Debit Notes, and Supplier Payments | APPROVED |

## Tax rules (2026-12-18, see `docs/BRD/TAX_FLOW_AUDIT.md`)
- GST on a purchase invoice follows the supplier's GST category: composition / unregistered = no GST; SEZ = IGST; reverse charge = GST computed but not owed to the supplier. Overseas suppliers are rejected (imports not supported).
- `isReverseCharge` defaults to the supplier's switch; `applyTds` defaults to yes when the supplier has a TDS section. The create response carries `warnings` (no PAN, MSME > 45 days, TDS switched off).
- `placeOfSupply` (company state) is stored on the invoice and sent to ERPNext.
- Items can be flagged `itcBlocked` (s.17(5)); bill lines default `itcEligible` from the item and can be overridden. Debit notes copy reverse charge and place of supply from the bill.

## Bill quantity matching (2026-12-18)
- A purchase invoice line linked to a receipt line (`prItemId`) may not exceed the received qty minus qty already returned minus qty already billed on other invoices (goods sent back before billing are never billed; a return made after the bill is settled by a debit note). A line linked only to a PO line (`poItemId`) is checked against the ordered qty. Lines linked to neither (direct bills, Q-021) are not checked.
- Company setting `billQtyTolerancePercent` (default 0, max 20) lets a line exceed the limit by that percent, e.g. for fabric length differences.
- Quantity is reserved when the invoice is created (drafts count) and given back if the accounting engine refuses the invoice. There is no invoice cancel yet (ADR-010), so there is no other release.
- The bill line's item must equal the linked receipt / order line's item.

## Receiving against a purchase order (2026-12-18)
- A receipt against a PO must be for the same supplier, and every line must pick a PO line (`poItemId`) with the same item and unit. Goods not on the order go on a separate direct receipt (no PO).
- A receipt line may not exceed the PO line's ordered qty minus what is already received and what is on other draft receipts. Company setting `receiptQtyTolerancePercent` (default 0, max 20) allows a small over-delivery. The check runs again on submit with an atomic increment, so two receipts submitted at once cannot both pass.
- Partial receipts are supported: the PO becomes `PARTIALLY_RECEIVED` and stays open until every line is received (`RECEIVED`).
- `GET /purchase-orders?supplierId=&status=&open=true` (open = submitted or partly received) and `GET /purchase-receipts?supplierId=&purchaseOrderId=&submitted=true` give the screens their pick-lists.

## Debit note quantity limit (2026-12-18)
- All debit notes against one invoice line together may not exceed the invoiced qty (`debitedQty` on the line, drafts counted, reserved atomically; given back if the accounting engine refuses the note).

## Document numbering (2026-12-18)
- All document codes (PO, PR, PRET, PINV, DN, PAY here; SO, DLN, SRET, SINV, CN, REC in sales) come from a per-company counter table (`document_counters`) incremented atomically in the same transaction as the document. Two saves at once get different numbers; a rolled-back save gives its number back; a number is never reused after a document is deleted (a refused invoice leaves a gap).

## Cancelling (2026-12-18, ADR-010)
- `POST /purchase-orders|purchase-receipts|purchase-returns/:id/cancel` with a mandatory `reason`. A submitted receipt can be cancelled only when no active return and no invoice refer to it and the goods are still in stock (unless `negativeStockAllowed`); it writes reversing stock lines (`isReversal`), gives back the PO received qty and recomputes the PO status. A submitted return puts the goods back in stock. Cancelled documents stay on file with `cancelledAt`, `cancelledById`, `cancelReason`.
- Company setting `booksLockedUntil`: documents dated on or before it cannot be created or cancelled.
- `POST /purchase-invoices|debit-notes|supplier-payments/:id/cancel` with a mandatory `reason`. Invoice: same day only, no payment, no note, books open. Note: restores the invoice balance and note quantity. Payment: restores the invoice balance; blocked if TDS on the bill is probably already deposited (after the 7th of the next month). A synced document is cancelled in ERPNext through the outbox; one cancelled before it ever synced is skipped.
- A purchase invoice or debit note draft is kept only if accounting (ERPNext) has priced it: its GST and total on the draft are accounting's, not our estimate. If the party, item, unit or payment terms are not yet set up in accounting, or accounting is unreachable or refuses, the draft is not kept (quantity given back) and the user sees the reason and tries again. A draft that accounting has not confirmed (sync status not SUCCESS) cannot be submitted. (2026-12-21)
- **Delete a draft (purchase invoice, debit note, owner decision 2026-12-21):** only while the status is DRAFT (`DELETE /purchase-invoices, debit-notes/{id}`). Accounting's draft is hard-deleted first (a posted document is refused); if that fails nothing changes here. Our row is kept with status DELETED (with `deletedAt` and `deletedById`) so the number is never reused and history stays; it is hidden from lists, and no report counts it. Quantity it reserved is given back, and a deleted debit note no longer blocks the same supplier bill number or cancelling its invoice. A submitted document is cancelled, not deleted.
- **Delete a draft (purchase order, purchase receipt, purchase return; owner decision 2026-12-21):** only while DRAFT (`DELETE /purchase-orders/{id}`, `/purchase-receipts/{id}`, `/purchase-returns/{id}`). Same rule as the sales side: our system only, a draft holds no stock or quantity, so the row is kept as DELETED, hidden, number never reused, and not counted as an open draft receipt. A submitted one is cancelled, not deleted.
