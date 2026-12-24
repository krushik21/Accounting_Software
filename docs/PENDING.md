# Pending work (decided or discussed, not built yet)

Newest first. Move an item out when it is built and merged.

## A. Open items to discuss one by one (listed 2026-12-22, none built)

1. **Edit a draft.** Step 1 built 2026-12-22: orders, receipts / delivery notes and returns (purchase and sales) have an **Edit** button on draft rows; the draft keeps its number
   and is checked again as on save (a bad edit changes nothing). Still open: step 2 bills, invoices and debit / credit notes (also update the draft in accounting and wait for its
   GST / TDS figures); step 3 payments (bank and TDS details).
2. ~~Direct bill / invoice moves stock~~ — built 2026-12-22 (section 1). The double-count gap (receiving the same order after a direct bill) is blocked too.
3. **Per-company HSN/SAC list.** Today one shared list for all companies (ADR-018). Decide: keep shared (recommended) or per company.
4. ~~Company setup flow: save first, connect after~~ — **built 2026-12-22** (branch `feat/company-setup-flow`, Option A: operations make the ERPNext site). The admin saves the company with its site name
   ("Waiting for ERPNext connection"), then a connection page has the ERPNext address and the key and secret (printed when the site is made; the "Open ERPNext" button was removed 2026-12-23 because a new site only shows its setup wizard) (Test connection, Save & Set Up Company). The company list
   shows Finish setup / View progress / Fix setup and a progress screen ends on the next step. Setup starts only after the key is saved. A Settings panel on the sidebar card has Change company,
   Log out and Delete company (refused when anything is saved in the company). **Still undecided: who makes the ERPNext site itself** (Option B later: a helper on the ERPNext server).
   See `docs/DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md` section 8. **Not yet seen in a browser on a real second site.**
5. **Who runs per-company ERPNext backups and upgrades** (operations question, still open).
6. **Advance payments** (section 0).
7. **Using credit with a party** against the next bill or payment (needs a matching ERPNext payment entry).
8. **Reopen an order quantity after a return** (optional "will replace" tick on the return form). Owner decided to leave as is for now.
9. **Lot number** is enforced only in the form, not by the backend (a lot-tracked item with no lot, or a delivery naming a lot the warehouse does not hold, is accepted if sent straight to the server). Planned: refuse both on the server, for lot-tracked items only. ~~Future-date rule~~ built 2026-12-22 (documents dated after today are refused).
10. **Not yet seen in a browser:** the **Create ERPNext Site** button and its progress (built 2026-12-23, REQ-COM-017; production still needs the helper run as a service, a site domain instead of `.localhost`, and a private network to it), the whole new company flow (Add company, connect page, progress screen, business-setup step, Settings panel and Delete company), Change Key card on the company page, adding an item in a new company (HSN code and item created on that company's own site), the Unpaid / Partially paid / Paid badge.
11. **Old company TST** (test) still has its ERPNext company on the shared site; can be dropped and recreated.
12. **Dependabot PRs** #96 to #105, #22 waiting; #21 and #23 are blocked for an unknown reason.
13. Other: roles (a client's staff logins with limited rights; to be defined), e-invoice, stock valuation, Playwright tests, frontend CI, stale `docs/HANDOVER.md`.
14. ~~"Finish business setup" step in the company wizard~~ — **built 2026-12-22 as an optional step** (the owner said it can be skipped and done later under Default Masters). After the books are
    ready it offers a bank account, payment terms (Net 30 filled in) and the default customer group and territory (the usual ones chosen); opening it copies ERPNext's standard groups, territories and
    units in. Every part can stay empty and "Skip for now" goes to the dashboard. From the code, a brand-new company starts with the GST accounts, default ledgers and "stock out of accounting" green,
    and the bank account, payment modes, payment terms and sales defaults missing; the step fills all four (payment modes follow the default bank once ERPNext has it). **Not yet seen on a real new site.**
    Not built: a separate "Accounting Readiness" run inside the step (the card on Default Masters shows it as before).
15. **Opening balances and data import for clients who are not starting fresh** (raised 2026-12-22). Spreadsheet import of customers,
    suppliers and items is built (2026-12-24: Import button on those screens). Unpaid bills, cash and bank are built too
    (Opening Balances page), and so is opening stock (quantity in the app, value in ERPNext). Next: a closing stock entry (the value does
    not go down when goods are sold) and the other balances; not decided or built. The 14 Dec decision "every company starts fresh"
    (Q-018, REQ-COM-005) does not fit software given to many clients, so Q-018 is reopened. Options for how much of the old books comes over: A dues only; B open items (dues bill by bill, stock,
    bank and cash, one balancing entry), recommended; C full trial balance when the client's CA supplies one; D full history, not recommended. Also how data goes in (typed screens, spreadsheet
    upload with a preview, recommended; Tally file import later) and advice to start on 1 April. Idea for dues: an "opening bill / opening invoice" with no items, GST, TDS or stock, shown in
    Money to receive / to pay and paid on the normal payment screen. See `docs/ACCOUNTING_INFO/11-opening-balances.md`; CA questions 28 to 31.
16. **Delete company: how strong?** Built the careful way (2026-12-22): only while nothing is saved in the company, name typed to confirm. A company that has records is refused, so a test company
    that was used stays in the list. Open: should an admin ever be able to delete a company with records (for example a development-only wipe, or an archive instead), and how long must the books be
    kept? Asked in `docs/ACCOUNTING_INFO/CA_QUESTIONS.md` row 32.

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
