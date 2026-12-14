# Purchase Management – Module BRD

**Module code:** PUR
**Module status:** PROPOSED. Flow written as DRAFT on 2026-12-14 from ADR-017; details are asked when this module starts (after default masters, items, customers and suppliers).
**Last updated:** 2026-12-14

## Plain-language summary
How buying works: we order from a supplier, receive the goods, record the supplier's bill, and pay. Orders and goods stay in our app. Only the money side (bill, payment, debit note) also goes to ERPNext, which is our accounting engine ([ADR-017](../../ARCHITECTURE/ARCHITECTURE_DECISIONS.md)).

## Flow (DRAFT)
| Step | Document | Created in | Stock change (our app only) | Sent to ERPNext | When it goes to ERPNext |
|---|---|---|---|---|---|
| 1 | Purchase Order (PO): what we ordered, from whom, at what rate | Our app | None | No | Never |
| 2 | Purchase Receipt (goods received, against the PO) | Our app | Stock goes **up** in the receiving warehouse | No | Never |
| 3 | Purchase Invoice (the supplier's GST bill, against the receipt or PO) | Our app | None (stock already came in at step 2) | **Yes**: as a Purchase Invoice for non-stock items, update stock off. ERPNext works out GST, posts the expense/purchase and supplier balance, and the bill shows in GST returns. | When the invoice is saved as final (posting model: ADR-016, decided when this module starts) |
| 4 | Payment to supplier (against one or more invoices, or as an advance) | Our app | None | **Yes**: as a Payment Entry (Pay), linked to the invoices | When the payment is saved as final |
| R1 | Purchase return: goods sent back to the supplier | Our app | Stock goes **down** | No | Never |
| R2 | Debit note for the return (or for a rate difference) | Our app | None | **Yes**: as a Purchase Invoice marked return (debit note) against the original invoice | When saved as final |

### What this means
- ERPNext never sees POs, receipts or stock. Its purchase reports show bills and payments only; order and stock reports come from our app.
- In ERPNext, "PO required before purchase invoice" and "receipt required" are switched off (REQ-MST-006; Q-021 answered).
- Our app keeps the link PO → receipt → invoice, so we can show what is ordered, received and billed.
- Closing stock for accounts comes from our app (Q-027).

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-PUR-001 | Purchase Order | Purchase Order, in our app only (ADR-017). Flow step 1. | DRAFT |
| REQ-PUR-002 | Purchase Receipt | Goods received; stock in our app; our app only (ADR-017). Flow step 2. | DRAFT |
| REQ-PUR-003 | Purchase Invoice | Supplier bill: our DB and ERPNext, no stock update in ERPNext (ADR-017). Flow step 3. | DRAFT |
| REQ-PUR-004 | Payment to supplier | Our DB and ERPNext (ADR-017). Flow step 4. | DRAFT |
| (later) | Purchase return + debit note | Flow steps R1/R2. A requirement ID is given when this module is detailed. | – |

## Pending Clarifications (asked one at a time when this module starts)
- Can a receipt be partial (part of the PO now, rest later)? Can one invoice cover several receipts?
- Can a supplier bill be entered without a PO or receipt (e.g. services, expenses)?
- Bill number unique per supplier and required on GST bills (Q-023).
- Advance payments to suppliers; TDS on purchases (Q-026).
- Edit/cancel rules after a bill is posted (ADR-010).
- How the invoice is posted to ERPNext: right away or in the background (ADR-016).

## History
- 2026-12-14: Placeholder replaced by the DRAFT flow above, written from ADR-017 at the owner's request ("only add in brd", 13:17 UTC). Earlier note "ERPNext purchase flow can be Purchase Order, Purchase Receipt, Purchase Invoice, Payment Entry" is superseded by ADR-017 (only the invoice and payment go to ERPNext).
