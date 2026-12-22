# Pending work (decided or discussed, not built yet)

Newest first. Move an item out when it is built and merged.

## A. Open items to discuss one by one (listed 2026-12-22, none built)

1. **Edit a draft.** Step 1 built 2026-12-22: orders, receipts / delivery notes and returns (purchase and sales) have an **Edit** button on draft rows; the draft keeps its number
   and is checked again as on save (a bad edit changes nothing). Still open: step 2 bills, invoices and debit / credit notes (also update the draft in accounting and wait for its
   GST / TDS figures); step 3 payments (bank and TDS details).
2. ~~Direct bill / invoice moves stock~~ — built 2026-12-22 (section 1). The double-count gap (receiving the same order after a direct bill) is blocked too.
3. **Per-company HSN/SAC list.** Today one shared list for all companies (ADR-018). Decide: keep shared (recommended) or per company.
4. **Create the company's ERPNext site automatically** (Option A: operations run `bench new-site` and make the key; Option B: a provisioning helper on the ERPNext host).
   Also: second "connection" page after create, with a "Waiting for ERPNext connection" state, a "Finish setup" action in the picker and a progress screen that
   ends on the dashboard. See `docs/DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md` section 8.
5. **Who runs per-company ERPNext backups and upgrades** (operations question, still open).
6. **Advance payments** (section 0).
7. **Using credit with a party** against the next bill or payment (needs a matching ERPNext payment entry).
8. **Reopen an order quantity after a return** (optional "will replace" tick on the return form). Owner decided to leave as is for now.
9. **Lot number** is enforced only in the form, not by the backend (a lot-tracked item with no lot, or a delivery naming a lot the warehouse does not hold, is accepted if sent straight to the server). Planned: refuse both on the server, for lot-tracked items only. ~~Future-date rule~~ built 2026-12-22 (documents dated after today are refused).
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

## 1. Direct bill / invoice moves stock (built 2026-12-22)

**Problem.** Stock lives only in our app (ADR-017); ERPNext gets invoices with `update_stock: 0`. A purchase bill
or sales invoice with no receipt / delivery behind it moved no stock.

**Owner's answers (2026-12-22).** Warehouse required: yes. List old documents with no stock entry: yes. Always on: yes.

**What was built.** No receipt or delivery note is made behind the scenes: the bill / invoice writes its own stock lines.
- A line is "direct" when it is a goods item (not a service) and has no receipt (bill) / no delivery (invoice) behind it. A line made from
  a receipt / delivery moves nothing here, because that document already did.
- Form: a required **Warehouse** field appears once there is a direct goods line (a lot number for lot-tracked items). Saving without it is refused.
- Draft moves nothing. **Submit** puts the goods in (bill) / takes them out (invoice, refused when stock is short unless negative stock is allowed).
- **Cancel** reverses the stock (refused, with a plain message, if the goods were already sold or sent back).
- **Older documents:** Inventory shows a yellow card listing submitted bills / invoices with direct goods and no stock entry. For each one you pick a
  warehouse and press "Add to stock" / "Take out of stock" (once per document).
- ERPNext is unchanged (it still does no inventory work).

**Closed 2026-12-22 (same PR).** A bill made straight from a purchase order (no receipt) adds the stock, so receiving the same order line afterwards is refused
(and a direct bill on a line already received is refused: bill from the receipt). Same on sales. The receipt / delivery order list hides orders with nothing left.

## 2. Other findings from the sales/purchase audit (2026-12-22), not decided

- Return giving quantity back to the order line: owner decided to LEAVE AS IS (debit/credit note covers the money). Possible later: optional
  "supplier/we will replace" tick on the return form that reopens the order quantity.
- Debit/credit note larger than what is owed: DONE 2026-12-22 (credit shown in the outstanding report, warning before submit).
  Still pending: USING that credit against the next bill / payment (needs a matching ERPNext payment entry).
- Credit limit: DONE 2026-12-22 (drafts counted, rechecked on submit, locked per customer).
- Payment / note against an invoice not yet sent: DONE 2026-12-22 (waits, then goes through). Two draft returns over the
  line: DONE 2026-12-22 (refused at save). Still pending: lot number enforced only in the form; future-date rule DONE 2026-12-22. DONE 2026-12-22: date-order checks, pick-lists ask the server for one party, rate warning already covers receipts.
