# Tax flow audit – customers, suppliers, purchase, sales

**Date:** 2026-12-18 · **Scope:** `backend/src/{customers,suppliers,purchase,sales,common}`, `erpnext-wrapper/src/{purchase,sales}`, module BRDs.
**Status:** fixes marked ✅ are in this PR. Everything under "Needs your CA's confirmation" is my reading of the law from secondary sources (tax-portal articles, Finance Act summaries), **not legal advice**.

## 1. Where is each tax setting kept? (party level vs per document)

| Item | Standard practice (Tally / ERPNext India Compliance) | Before this PR | After this PR |
|---|---|---|---|
| GST category (regular, composition, unregistered, SEZ, overseas…) | Party level, drives every document | Party level ✔, but **ignored** when computing GST on bills and invoices | ✅ Drives GST on every purchase bill and sales invoice (`common/tax/tax-rules.ts`) |
| TDS section (supplier) | Party default; switchable per bill | Party level ✔, but the bill defaulted to **no TDS** unless the user remembered `applyTds` | ✅ Default follows the supplier's section; switching off is allowed and warns |
| No-PAN TDS (s.206AA, higher rate) | Rate rises (up to 20%) | Supplier with a section must have a PAN ✔; a bill could still be forced without PAN silently | ✅ Warning on the bill; rate stays in ERPNext's withholding category |
| Reverse charge (RCM) | Party default + per-bill override | Supplier switch existed (REQ-SUP-008) but was **never read** by the purchase bill; GST was added to the supplier's payable | ✅ `isReverseCharge` on the bill (default = supplier switch); GST computed but not owed to the supplier |
| MSME (s.43B(h)) | Party flag; due-date warning | Flag stored, nothing used it | ✅ Warning when credit days > 45 for Micro/Small |
| Place of supply | Stored on every invoice (GSTR-1 needs it) | Not stored; sales used the **billing** state | ✅ Stored on purchase bills and sales invoices; sales uses the delivery (shipping) state |
| TCS | Party flag + per document | Not built | Not needed for goods – see §3 |
| TDS deducted by customers | Receipt records TDS receivable | Not built | ✅ Per-invoice `tdsAmount` on customer receipts (follow-up PR) |

## 2. Fixed in this PR

| # | Gap | Risk | Fix |
|---|---|---|---|
| F1 | Bills from **composition** or **unregistered** suppliers were charged GST like a registered supplier's | High – wrong payable, ITC claimed on tax nobody charged | `NONE` mode: no GST on the bill, note shown (CGST Act s.10(4), s.24) |
| F2 | **SEZ** supplier / customer in the same state got CGST+SGST | High – wrong tax head | Always IGST (IGST Act s.7(5)) |
| F3 | Supplier **reverse charge** setting ignored | High – RCM liability missed | Bill field `isReverseCharge`; GST computed, payable to supplier excludes it; sent to ERPNext as `is_reverse_charge` |
| F4 | TDS never applied unless asked | High – TDS not deducted although supplier has a section | Default from supplier section; warnings for no-PAN and for switching off |
| F5 | **Export** (overseas customer) charged GST | High | Zero-rated under LUT; blocked with a clear message if the company LUT number is empty |
| F6 | Sales used billing state for GST | Medium – goods go to the delivery state | Primary shipping address state, else billing |
| F7 | No place of supply stored | Medium – GSTR-1 / e-invoice need it | `place_of_supply` column on both invoices, sent to ERPNext as `24-Gujarat` / `96-Other Countries` |
| F8 | MSME credit period unchecked | Medium – s.43B(h) | Warning on the bill |
| F9 | Overseas supplier bills silently treated as domestic | Medium | Rejected: "imports not supported yet" |

Warnings come back in `warnings: string[]` on the create purchase-invoice response; they never block the bill.

## 3. Law checks (what I verified)

- **TCS on sale of goods, s.206C(1H):** omitted from 1 Apr 2025 (Finance Act 2025). No customer-side TCS is built, on purpose. TCS still exists for a few items (e.g. scrap, minerals); add a customer flag only if you sell those.
- **Higher TDS/TCS for non-filers, s.206AB / 206CCA:** omitted from 1 Apr 2025; only the no-PAN rule (s.206AA) remains. We do not check "specified person" status.
- **Reverse charge on unregistered suppliers, s.9(4):** now narrow and notification-based (e.g. real-estate promoters), so it is **not** applied automatically to unregistered suppliers. RCM applies to notified services (s.9(3), e.g. GTA freight) – that is what the supplier switch is for.
- **MSME s.43B(h):** applies to Micro and Small suppliers only, 45 days with a written agreement, 15 without. The BRD allows `MEDIUM`; the rule ignores it.
- **Income-tax Act 2025 (from 1 Apr 2026):** TDS section numbers change; imported section names may be stale (already noted in SUPPLIER BRD rule 7).
- **GST 2.0 rates** were handled in the previous PR (#62).

## 4. Open gaps (not fixed here – recommended next)

| # | Gap | Why it matters | Suggested fix |
|---|---|---|---|
| G1 ✅ | **TDS deducted by customers** on our receipts is not recorded — *fixed in the follow-up PR* | Customer pays less than the invoice; invoice stays "outstanding"; no TDS receivable for Form 26AS matching | Add `tdsDeducted` per allocation on customer payment, book to a TDS Receivable ledger |
| G2 ✅ | *Fixed in the follow-up PR (item flag + line flag).* **ITC blocked / ineligible (s.17(5))**: food, club fees, motor cars, personal use | Overclaimed ITC | Item- or line-level `itcEligible` flag, send "Ineligible ITC" to ERPNext |
| G3 | **E-invoice and e-way bill** not implemented | Mandatory above the turnover / consignment thresholds | Needs India Compliance credentials; separate PR |
| G4 | **Lower-deduction certificate (s.197)** for suppliers | TDS cut at full rate although the certificate allows less | Certificate number, rate, validity on supplier |
| G5 ✅ | *Fixed in the follow-up PR.* Credit / debit notes copy lines pro-rata from the original but do not carry `isReverseCharge` / place of supply | RCM debit notes net wrongly | Copy the two fields |
| G6 | TDS base: should exclude GST when GST is shown separately (CBDT Circular 23/2017) | Over-deduction | Confirm the ERPNext withholding category uses net total |
| G7 | MSME payment ageing report and due-date alerts | Needed to use the s.43B(h) flag | Reports module |
| G8 | Imports (overseas suppliers, bill of entry, IGST on import) | Rejected for now | Separate flow |
| G9 | ERPNext side of RCM (accounts and `is_reverse_charge` behaviour) is **unverified** – no ERPNext available in this environment | Posting may differ | Test against a real ERPNext before relying on RCM bills |

## 5. Needs your CA's confirmation

1. Unregistered and composition supplier bills carry **no GST and no ITC**.
2. SEZ customers are charged IGST (no "without payment of tax" mode yet).
3. Exports are allowed only when an LUT number is on file; otherwise they are blocked rather than charging IGST with refund.
4. Purchase place of supply = company state; sales = delivery state.
5. MSME warning at > 45 days (we do not model the 15-day no-agreement case).
6. TDS is applied by default when the supplier has a section.

## 6. Sources

- Finance Act 2025 summaries: [TCS on sale of goods omitted](https://taxguru.in/income-tax/budget-2025-tcs-sale-goods-omitted-april-2025.html), [analysis of key amendments](https://taxguru.in/income-tax/analysis-finance-act-2025-key-direct-tax-amendments.html)
- Reverse charge: [Section 9(4) abeyance and revival](https://taxguru.in/goods-and-service-tax/gst-reverse-charge-section-9-4-abeyance-amendment-revival.html), [GST Council RCM flyer](https://www.gstcouncil.gov.in/sites/default/files/e-version-gst-flyers/Reverse%20charge%20Mechanism.pdf)
- MSME: [ClearTax on s.43B(h)](https://cleartax.in/s/section-43bh-of-income-tax-act), [Tally guide](https://tallysolutions.com/accounting/section-43b-h-msme-payment-rules-compliance/)

## 7. Follow-up PR: G1, G2, G5 (2026-12-18)

- **G1 customer TDS:** each allocation on a customer receipt takes an optional `tdsAmount`. `amount` is the cash received; cash + TDS settle the invoice. TDS above 20% of the invoice's taxable value is rejected as a typing error. In ERPNext the Payment Entry gets a deduction row to account `TDS Receivable - <company abbr>`, which **must exist in the chart of accounts** (unverified here). Reconcile it with Form 26AS.
- **G2 blocked ITC:** `Item.itcBlocked` (s.17(5)) marks items whose credit is not allowed; the purchase bill line takes `itcEligible` from the item unless the user overrides. A warning is returned when a blocked line carries GST. Sent to ERPNext as `is_ineligible_for_itc` on the item row (**field name unverified**). There is no UI yet for the item flag.
- **G5 notes:** debit notes copy `isReverseCharge` and `placeOfSupply`; credit notes copy `placeOfSupply` and `isExport`. A debit note against a reverse-charge bill reduces only the taxable value (GST was never owed to the supplier).
- Open for the CA: s.17(5) is a list of categories, not only items, so the item flag is a practical shortcut; the bill-line override covers the rest.
