# Sales Management – Module BRD

**Module code:** SAL
**Module status:** PROPOSED. Flow written as DRAFT on 2026-12-14 from ADR-017; details are asked when this module starts (after default masters, items, customers and suppliers).
**Last updated:** 2026-12-14

## Plain-language summary
How selling works: a customer orders, we send the goods, we raise the GST invoice, and the customer pays. Orders and goods stay in our app. Only the money side (invoice, payment, credit note) also goes to ERPNext, which is our accounting engine ([ADR-017](../../ARCHITECTURE/ARCHITECTURE_DECISIONS.md)).

## Flow (DRAFT)
| Step | Document | Created in | Stock change (our app only) | Sent to ERPNext | When it goes to ERPNext |
|---|---|---|---|---|---|
| 1 | Sales Order (SO): what the customer ordered, at what rate | Our app | None (stock may be reserved; to be asked) | No | Never |
| 2 | Delivery Note (goods sent, against the SO) | Our app | Stock goes **down** from the dispatch warehouse | No | Never |
| 3 | Sales Invoice (our GST invoice, against the delivery note or SO) | Our app | None (stock already went out at step 2) | **Yes**: as a Sales Invoice for non-stock items, update stock off. ERPNext works out GST, posts income and the customer balance, and the invoice shows in GST returns (and e-invoice / e-way bill if used, Q-025). | When the invoice is saved as final (posting model: ADR-016, decided when this module starts) |
| 4 | Payment received (against one or more invoices, or as an advance) | Our app | None | **Yes**: as a Payment Entry (Receive), linked to the invoices | When the payment is saved as final |
| R1 | Sales return: goods come back from the customer | Our app | Stock goes **up** | No | Never |
| R2 | Credit note for the return (or for a rate difference / discount) | Our app | None | **Yes**: as a Sales Invoice marked return (credit note) against the original invoice | When saved as final |

### What this means
- ERPNext never sees sales orders, delivery notes or stock. Its sales reports show invoices and payments only; order and dispatch reports come from our app.
- In ERPNext, "SO required before sales invoice" and "delivery note required" are switched off (REQ-MST-006; Q-022 answered).
- Our app keeps the link SO → delivery note → invoice, so we can show what is ordered, sent and billed.
- The invoice number and GST amounts come back from ERPNext and are stored on our invoice (we never calculate GST ourselves).

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-SAL-001 | Sales Order | Sales Order, in our app only (ADR-017). Flow step 1. | DRAFT |
| REQ-SAL-002 | Delivery Note | Goods sent; stock in our app; our app only (ADR-017). Flow step 2. | DRAFT |
| REQ-SAL-003 | Sales Invoice | Our DB and ERPNext, no stock update in ERPNext (ADR-017). Flow step 3. | DRAFT |
| REQ-SAL-004 | Payment received | Our DB and ERPNext (ADR-017). Flow step 4. | DRAFT |
| (later) | Sales return + credit note | Flow steps R1/R2. A requirement ID is given when this module is detailed. | – |

## Pending Clarifications (asked one at a time when this module starts)
- No quotation step (Q-009 answered: SO → DN → invoice → payment).
- Can a delivery be partial? Can one invoice cover several deliveries?
- Can an invoice be raised without an SO or delivery note (e.g. direct counter sale)?
- E-invoice and e-way bill (Q-025).
- Advance payments from customers; TCS (Q-026).
- Edit/cancel rules after an invoice is posted (ADR-010).
- How the invoice is posted to ERPNext: right away or in the background (ADR-016).

## History
- 2026-12-14: Placeholder replaced by the DRAFT flow above, written from ADR-017 at the owner's request ("only add in brd", 13:17 UTC). Earlier note "ERPNext sales flow can be Quotation, Sales Order, Delivery Note, Sales Invoice, Payment Entry" is superseded by ADR-017 (only the invoice and payment go to ERPNext).
