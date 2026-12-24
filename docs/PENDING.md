# Pending work (decided or discussed, not built yet)

Checked against the code on 2026-12-24. Item numbers stay the same because other documents point to them.

## To build

| Item | What is left |
|---|---|
| 1. Edit a draft | Bills, invoices and debit / credit notes (also update the draft in accounting and wait for its GST / TDS figures), then payments (bank and TDS details). Orders, receipts, delivery notes and returns are done. |
| 6. Advances, what is left | Receipt voucher and refund of an advance; GST on export advances; an advance with TDS set against a bill made before it. |
| 13. E-invoice | Not built. |
| 13. Stock valuation | Not built. |
| 13. Browser tests (Playwright) | None yet. |
| 13. Web app in CI | CI checks the backend and the accounting service only. A new `ci.yml` with a web app job was prepared on 2026-12-24; the owner has to commit it (our GitHub login cannot change workflow files). |
| 15. Full migration test | Enter one client's whole trial balance and check that our reports match it. Never done. |
| Journal entry phases 2 and 3 | Templates, repeating entries, attachments; party lines, GST and TDS adjustments. See `docs/DEVELOPMENT/PLAN_JOURNAL_ENTRY.md`. |
| Change history on bills and payments | Who changed what (journal entries have it). |

## Known gaps to fix (found 2026-12-24)

Found by reading the code while answering test-case questions. None has been reproduced by a test yet, so
reproduce each one before fixing it. Q numbers point to the "Open questions" sheet of the test-case workbook.

| Gap | What goes wrong | Likely fix | When |
|---|---|---|---|
| G1. Lock date not checked at submit (Q34) | A draft saved before the books were locked can still be submitted into the locked period. The order switch, bill number and over-quantity % are not checked again either. | Check the lock date on every submit. | Before real books |
| G2. GST paid to the government cannot be recorded (Q14) | Journal entries refuse GST accounts (except opening entries), so after the first GST payment the bank balance or GST dues are wrong. | A "GST payment / set-off" entry. | Before real books |
| G3. Overseas supplier stops at the bill (Q42) | Purchase order and receipt are allowed, the bill is refused, so the goods can never be billed. | Refuse it at the order, receipt and payment (imports are not built). | Before real books |
| G4. TDS cut at exactly the limit (Q27) | ERPNext deducts when the amount equals the limit; we believe the law says "exceeds". | Ask the CA first (CA question 58). | After the CA answers |
| G5. Customer TDS with an advance (Q29) | When an advance pays the whole invoice no money moves, so the customer's TDS cannot be entered and part of the invoice stays unpaid. | Let a receipt that only uses an advance carry TDS. | Before a client who needs it |
| G6. Partly received order cannot be closed (Q32) | It stays open for ever. No money effect. | "Close order" button. | Can wait |

Not yet tested, run these with the test cases: totals with paise, including paying a bill in full (Q11); GST
half-rounding with round-off on (Q12); an advance used on an invoice with a different GST rate (Q44).

## To decide

| Item | Question |
|---|---|
| 4. Who makes the ERPNext site | In production. The **Create ERPNext Site** button works through a helper that still has to run as a service, with a site domain instead of `.localhost` and a private network to it. |
| 5. Backups and upgrades | Who runs them for each company's ERPNext site and for our database, and where the software is hosted. |
| 8. Order quantity after a return | Optional "will replace" tick on the return form. Owner decided to leave it as is for now. |
| Journal entries | The three questions in section 14 of the journal entry plan. |

## To check

| Item | What |
|---|---|
| 10. Screens not confirmed in a browser | No record of a check for: Change Key on the company page, adding an item in a brand-new company, the Unpaid / Partially paid / Paid badge, the business-setup step on a new site. |
| Cancel sent twice | Retrying a bill whose draft was already removed from accounting makes an unused draft there again (no accounting effect). |
| Ageing after a large note | Ageing for a part-paid invoice with a larger credit / debit note: accounting keeps the note apart, so it lists the rest of the invoice as due and the credit separately (the party's total is right; the app shows the invoice as nil). Using the credit clears it. |

## Done

- 6. Advances paid and received, set against bills, from the old books too, GST on service advances, TDS on supplier advances (2026-12-24, `ACCOUNTING_INFO/14-advances.md`).
- TDS bills showed too little still to pay (TDS taken off twice); fixed 2026-12-24.
- TDS report comes from the accounting books (2026-12-24); every report now does.
- Use a party's credit against the next invoice or bill (2026-12-24). Not built: paying it back as a refund.
- Lot numbers checked by the server: a lot-tracked line needs a lot, and going out needs a lot the warehouse holds (2026-12-24).
- Staff roles: owner decided 2026-12-24 they are not needed for now; only ADMIN exists.
- 2. A direct bill or invoice moves stock (section 1).
- 3. HSN/SAC list: one shared by all companies (ADR-018; owner confirmed 2026-12-24).
- 4. Company setup: save first, connect after (`docs/DEVELOPMENT/PLAN_COMPANY_OWN_ERPNEXT_SITE.md`).
- 11. Old test company TST: gone from our database and from the shared ERPNext site (checked 2026-12-24).
- 12. The waiting Dependabot pull requests (none are open).
- 13. `docs/HANDOVER.md` rewritten.
- 14. "Finish business setup" step when a company is created.
- 15. Old books, mostly: spreadsheet import, unpaid bills, cash and bank, opening stock, and other balances (loans, assets, capital) as journal entries. What is still missing is under To build.
- 16. A company with records can never be deleted (owner, 2026-12-24); the app already refuses it. How long books must be kept is still a CA question (row 32).
- Debit / credit note larger than what is owed, credit limit, payment against an invoice not yet sent, date-order checks, future dates refused.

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
