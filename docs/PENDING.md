# Pending work (decided or discussed, not built yet)

Newest first. Move an item out when it is built and merged.

## A. Open items to discuss one by one (listed 2026-12-22, none built)

1. **Edit a draft** (orders, receipts, returns, bills, invoices, notes). Today a draft can only be submitted or deleted. Needs an update call per
   document type on the backend (drafts only, same checks as save) and an Edit button on draft rows. Drafts already sent to accounting need care.
2. **Direct bill / invoice moves stock** (see section 1). Owner answers still needed: warehouse required? list old documents with no stock entry? always on?
3. **Per-company HSN/SAC list.** Today one shared list for all companies (ADR-018). Decide: keep shared (recommended) or per company.
4. **Create the company's ERPNext site automatically** (Option A: operations run `bench new-site` and make the key; Option B: a provisioning helper on the ERPNext host).
   Also: second "connection" page after create, with a "Waiting for ERPNext connection" state, a "Finish setup" action in the picker and a progress screen that
   ends on the dashboard. See `docs/DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md` section 8.
5. **Who runs per-company ERPNext backups and upgrades** (operations question, still open).
6. **Advance payments** (section 0).
7. **Using credit with a party** against the next bill or payment (needs a matching ERPNext payment entry).
8. **Reopen an order quantity after a return** (optional "will replace" tick on the return form). Owner decided to leave as is for now.
9. **Lot number** is enforced only in the form, not by the backend. **Future-date rule**: should documents dated after today be refused?
10. **Not yet seen in a browser:** Change Key card on the company page, adding an item in a new company (HSN code and item created on that company's own site), the Unpaid / Partially paid / Paid badge.
11. **Old company TST** (test) still has its ERPNext company on the shared site; can be dropped and recreated.
12. **Dependabot PRs** #96 to #105, #22 waiting; #21 and #23 are blocked for an unknown reason.
13. Other: roles, e-invoice, data import, stock valuation, Playwright tests, frontend CI, stale `docs/HANDOVER.md`.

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
