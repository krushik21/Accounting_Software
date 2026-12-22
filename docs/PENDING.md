# Pending work (decided or discussed, not built yet)

Newest first. Move an item out when it is built and merged.

## 0. Advance payments (discussed 2026-12-22, to be designed as its own piece)

**Today.** A payment or receipt must be split across at least one invoice, so "customer paid ₹50,000 in advance against an
order" (or an advance to a supplier) cannot be recorded before the invoice exists.

**Needed.** (a) A payment with an unallocated part, kept as credit with the party (the outstanding report already shows
credit worked out from invoices; advances need their own record). (b) A screen to allocate an advance to invoices later.
(c) ERPNext: an unallocated Payment Entry, later matched to the invoice. (d) Tax: GST on advances (believed not due for goods,
secondary sources only, unconfirmed) and TDS on advances (already an open gap in the tax audit): needs CA questions.

**Owner to answer.** Does the business take advances from customers or pay advances to suppliers, and how often?

## 1. Direct bill / invoice moves stock (discussed 2026-12-22, waiting for owner's answers)

**Problem.** Stock lives only in our app (ADR-017); ERPNext gets invoices with `update_stock: 0`. A purchase bill
or sales invoice with no receipt / delivery behind it moves no stock.

**Plan.** Stock still moves only through a receipt or delivery note; a direct bill/invoice gets one made for it.
- A line is "direct" when: stock item, no order, no receipt/delivery. Lines from an order or receipt are untouched.
- Form: a required **Warehouse** field appears once there is a direct stock line (lot number for lot-tracked items;
  invoices show stock and block when short). Service-only documents never show it.
- Draft: saves only the bill/invoice, no stock moves.
- Submit (one transaction): create + submit the receipt/delivery for the direct lines, link each bill line to it
  (so billed-quantity counting works), fail everything with a plain message if anything fails (e.g. not enough stock).
- Cancel: cancelling the bill/invoice cancels the auto document and takes stock back; blocked, with a plain message,
  if the goods were already sold or returned. The auto document is labelled "Created from PINV-xxxx".
- Not done: billing an order not yet received adds no stock (the later real receipt does); ERPNext stock unchanged;
  old bills untouched.

**Owner to answer.** (1) OK that a direct bill/invoice cannot be submitted without a warehouse? (2) List old bills/
invoices with no stock entry (read only)? (3) Always on, or a company setting? Recommendation: always on.

## 2. Other findings from the sales/purchase audit (2026-12-22), not decided

- Return giving quantity back to the order line: owner decided to LEAVE AS IS (debit/credit note covers the money). Possible later: optional
  "supplier/we will replace" tick on the return form that reopens the order quantity.
- Debit/credit note larger than what is owed: DONE 2026-12-22 (credit shown in the outstanding report, warning before submit).
  Still pending: USING that credit against the next bill / payment (needs a matching ERPNext payment entry).
- Credit limit: DONE 2026-12-22 (drafts counted, rechecked on submit, locked per customer).
- Payment / note against an invoice not yet sent: DONE 2026-12-22 (waits, then goes through). Two draft returns over the
  line: DONE 2026-12-22 (refused at save). Still pending: lot number enforced only in the form; no future-date rule decided (owner to say whether documents dated after today are refused). DONE 2026-12-22: date-order checks, pick-lists ask the server for one party, rate warning already covers receipts.
