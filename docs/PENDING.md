# Pending work (decided or discussed, not built yet)

Newest first. Move an item out when it is built and merged.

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

- Return should give quantity back to the order line (order shows "received 80", replacement can be received).
  Recommended yes; billing unaffected. ERPNext behaviour is from memory, not verified.
- Debit/credit note larger than what is owed vanishes (`max(0, ...)`): keep an unused **credit balance** on the party.
- Credit limit: count other drafts, recheck on submit, lock per customer.
- Warn on a return of billed goods that a debit/credit note is also needed.
- Payments against an invoice whose accounting sync failed; two draft returns passing at save; no advance payments;
  lot number enforced only in the form; no date-order checks found; receipt rate vs order rate; pick-lists load whole lists.
