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

---

# 8. Second audit: TDS, TCS, RCM and party-level settings (2026-12-22)

**Who wrote this:** a developer reading the code, plus an *accountant's reading* of public sources. It is **not legal advice**. Every legal statement marked **[CA]** comes from secondary sources (tax-portal articles, ERPNext docs, Finance Act summaries) or from my memory, and must be confirmed by the owner's CA. The matching rows are in `docs/ACCOUNTING_INFO/CA_QUESTIONS.md` (rows 17–24).
**Sources checked 2026-12-22:** Income Tax Department Finance Act 2025 text and its TDS threshold page; [TaxGuru: TCS on goods omitted](https://taxguru.in/income-tax/budget-2025-tcs-sale-goods-omitted-april-2025.html); [TaxGuru: Finance Act 2025 analysis](https://taxguru.in/income-tax/analysis-finance-act-2025-key-direct-tax-amendments.html); [Taxmann on s.393](https://www.taxmann.com/post/blog/section-393-income-tax-act-2025-tds); [TaxGuru TDS FY 2026-27](https://taxguru.in/income-tax/tds-rates-thresholds-fy-2026-27-effective-01-04-2026-income-tax-act-2025.html). The search tool could not open the CBIC site, so GST statements are from the earlier sources in §6 and my knowledge: **unconfirmed**.

## 8.1 Where each setting lives (party vs per transaction), and what Tally / ERPNext do

| Setting | BRD asks | Code before this PR | Level today | Tally / ERPNext India Compliance |
|---|---|---|---|---|
| GST category | SUP/CUS-001 | Party; drives GST on every document | Party (+ place-of-supply per document) | Party; ERPNext copies it onto the document |
| TDS section (supplier) | REQ-SUP-007 | Party default; bill can switch off | Party default + per bill override (`applyTds`, `tdsCategoryId`) | Same: party "Tax Withholding Category", override on bill |
| TDS rate / thresholds | REQ-SUP-007 | In ERPNext's Tax Withholding Category (not in our DB) | Section level (ERPNext) | Same (Tally: per ledger/nature of payment) |
| **Lower-deduction certificate s.197** | not in BRD | **Missing** | **Party: number, rate, valid-from, valid-to** (new). Bill shows a note; rate not applied automatically | ERPNext: "Lower Deduction Certificate" doc on the supplier; Tally: per-party override |
| No-PAN higher rate s.206AA | not in BRD | Bill warning only | Per bill warning; rate left to ERPNext | ERPNext applies the higher rate automatically |
| 206AB specified person | not in BRD | Not built | **Not needed**: s.206AB omitted from 1 Apr 2025 **[CA]** | ERPNext has a "specified person" check for old years |
| Reverse charge (RCM) | REQ-SUP-008 | Party flag + per bill override | unchanged | ERPNext: per supplier and per document ("Reverse Charge" tick) |
| **TCS on sales** | not in BRD | **Missing** | **Party flag, section, rate** (new, on Customer). Invoice shows a note; **TCS is not computed** | ERPNext/Tally: Tax Withholding Category of type Sales on the customer + per invoice |
| **Customer deducts TDS** | not in BRD | Only on the receipt (per allocation) | Party flag + section (new) so an invoice reminds the user; amount stays per receipt | Same: recorded on the payment |
| MSME | REQ-SUP-009 | Party flag; 45-day warning | unchanged | Tally: MSME report; ERPNext: no check |
| ITC blocked s.17(5) | REQ-PUR | Item flag + line override | unchanged | ERPNext: per item row "ineligible ITC" |
| E-invoice / e-way bill | NFR | Not built | unchanged | India Compliance generates IRN and e-way bill |

## 8.2 What I checked, rule by rule

**TDS sections** (current as far as I could verify; rates and thresholds live in ERPNext, not in this app, so they can be stale — row 9 of CA_QUESTIONS):
- **194C** contractors / job work: 1% individual/HUF, 2% others; single payment ₹30,000 or yearly ₹1,00,000. **194J** fees: 10% professional, 2% technical; threshold raised to ₹50,000 from 1 Apr 2025. **194H** commission: 2% (revised from 5%) and threshold ₹20,000. **194I** rent: threshold now ₹50,000 **per month** (was ₹2.4 lakh per year). **194A** interest: thresholds raised from 1 Apr 2025. **[CA]** for every figure here; I did not read the Act text itself.
- **194Q** purchase of goods: 0.1% on the part of payments to one seller above ₹50 lakh in a year, **only if the buyer's turnover was over ₹10 crore in the previous year**. For a textile buyer this is the most likely TDS section after 194C. Since 206C(1H) is gone, the old rule "194Q does not apply if the seller collects TCS" no longer matters **[CA]**. App: handled only if the owner picks the 194Q Tax Withholding Category on the supplier. Nothing checks the ₹10 crore turnover condition (row 17).
- **Deduction at invoice vs payment:** law says the *earlier* of credit and payment. The app deducts at **bill** time (the bill creates the TDS liability), which is the conservative reading and what ERPNext does by default. Advance payments to a supplier would not deduct TDS (gap T6).
- **Income-tax Act 2025 from 1 Apr 2026:** TDS moves to s.393 (194C → 393(1) Sl.6(i), 194Q → Sl.8(ii) in one source, another gives a different clause). Rates are said to be unchanged. **Today is after that date**: section names imported from ERPNext may still say "194C" etc. Not an error in the app, but the TDS report and Form 26Q headings need the CA's wording (row 18).
- **s.206AA (no PAN):** rate rises to 20% (or the section rate if higher). The app already forces a PAN when a TDS section is set on the supplier; a bill still warns if the PAN is empty.
- **s.206AB / 206CCA:** omitted from 1 Apr 2025 by the Finance Act 2025 **[CA]**. For bills dated before that, the higher rate would apply to non-filers; the app does not check "specified person" (old data only).
- **Base excludes GST** when GST is shown separately (CBDT Circular 23/2017). Whether the ERPNext category computes on net total is **unverified** (gap G6, still open).

**TCS:**
- **206C(1H)** (0.1% above ₹50 lakh of sales): does not apply from 1 Apr 2025. The Act did it by a proviso; either way no TCS on ordinary goods sales **[CA]**. A textile seller therefore needs **no** TCS on cloth.
- **206C(1)** goods such as scrap (1%), tendu leaves, timber, minerals etc.: still alive; 206C(1F) motor vehicles above ₹10 lakh. A textile mill selling **waste or scrap** would hit 206C(1). Hence the party-level fields. Rates are the buyer's-category ones; **[CA]** to confirm.
- The new fields **store** the setting and warn on the invoice. They do **not** compute or book TCS, because the ERPNext side (Tax Withholding Category type "Sales", TCS Payable account) is unverified without an ERPNext here, and a wrong posting is worse than a reminder.

**Reverse charge (RCM):**
- **s.9(3)** notified services (GTA freight 5% without ITC or 12%/18% with — rates are in the category/item), legal services from an advocate, security services from non-body-corporate, sponsorship, director fees, etc. The party flag fits this: it is per supplier. If a supplier sells **both** RCM services and normal goods, the flag is too coarse; the **per-bill override** exists for this reason.
- **s.9(4)** purchases from unregistered suppliers: since 13 Oct 2023 only notified classes (e.g. promoter buying land/building) **[CA]**; so the app **does not** auto-apply RCM to unregistered suppliers. A textile company buying from an unregistered job-worker normally has **no RCM**.
- **ITC on RCM:** claimable in the month the tax is *paid in cash* (not just booked); the app's GSTR-3B report shows RCM as a separate cash payment (existing behaviour).
- **Self-invoice and payment voucher:** a recipient buying under RCM from an *unregistered* supplier must raise a self-invoice (s.31(3)(f)) **[CA]**; the payment voucher rule (s.31(3)(g)) is reported as in force and relaxed for GTA — **[CA]**. **Not built** (gap R1).

**GST category rules:** composition and unregistered suppliers cannot charge tax (done in §2 F1). **SEZ**: IGST (done). **Overseas**: exports under LUT (done); import of goods/services is rejected (G8). **Deemed export** and **UIN holders** are treated like ordinary taxable parties (correct for tax charged; deemed-export refund/ITC conditions not modelled). **Tax deductor** (government TDS-GST deductor): treated as normal buyer.

**Place of supply:** sales = ship-to state, purchases = company state (both stored since PR #63). For *services* purchased the place of supply follows different rules (location of recipient — the company, so the same answer). Bill-to/ship-to split ("bill to X ship to Y") is **not** handled: only the customer's own primary shipping address is used, never a per-invoice ship-to (gap P1).

**Other items asked about:**
- **s.43B(h) MSME:** unchanged. Warning at bill time; no ageing alert (G7).
- **E-invoice / e-way bill:** e-invoice mandatory for businesses over ₹5 crore annual turnover; reporting within 30 days for ₹10 crore+ from 1 Apr 2025 **[CA]**. E-way bill above ₹50,000 consignment value, for movement of goods, **[CA]**. Neither is built (G3).
- **GST rounding:** the app rounds each tax amount to paise per line. The invoice total in the GST portal shows paise; the return rounds to the rupee. Whether the invoice should show a rounding line is **[CA]** (row 23).
- **Invoice mandatory fields (Rule 46):** supplier name/address/GSTIN, serial number (≤16 characters, unique per FY), date, customer details, HSN, quantity, taxable value, tax rate and amount by head, place of supply, signature. The app generates numbers (`SINV-…`) from counters; I did not audit the printed layout (there is no print view yet). Gap D1.

## 8.3 Gaps ranked by compliance risk

| Rank | # | Gap | Risk | Status |
|---|---|---|---|---|
| 1 | T1 | **Lower-deduction certificate** absent: TDS cut at full rate though the supplier holds a s.197 certificate (over-deduction = dispute) or, after expiry, certificate wrongly used | High | ✅ party fields + validation + bill note; automatic rate application **not built** (certificate not sent to ERPNext) |
| 2 | T2 | **194Q** buyer condition (turnover over ₹10 crore) not modelled; wrong section would deduct nothing | High | Open — needs CA input (row 17) |
| 3 | T3 | Section names after **Income-tax Act 2025** (s.393) may be stale | High (return headings) | Open — row 18 |
| 4 | C1 | **TCS** party setting missing; scrap sales would go out with no TCS | Medium (only if scrap is sold) | ✅ party fields + invoice note; computing and booking **not built** |
| 5 | T4 | Customer-deducted TDS only known at receipt time; nothing reminded the user | Medium | ✅ customer flag + section + invoice note |
| 6 | R1 | RCM **self-invoice / payment voucher** not generated | Medium | Open — rows 19–20 |
| 7 | T5 | TDS base excludes GST? (G6) | Medium | Open — needs ERPNext check |
| 8 | T6 | TDS on **advance** payments to suppliers not deducted | Medium | Open — row 21 |
| 9 | G3 | E-invoice / e-way bill | High once thresholds are crossed | Open — separate PR, needs India Compliance credentials |
| 10 | P1 | Per-invoice ship-to state | Medium | Open |
| 11 | D1 | Invoice print layout against Rule 46 | Medium | Open (no print view) |
| 12 | M1 | MSME ageing alerts (G7) | Low–Medium | Open |
| 13 | X1 | GST rounding presentation | Low | Open — row 23 |

## 8.4 What this PR changes

- **Supplier** (`POST/PATCH /api/suppliers`): `tdsLowerCertNo`, `tdsLowerRate` (0–100), `tdsLowerValidFrom`, `tdsLowerValidTo`. All four together, only with a TDS section, end date not before start date. Clearing the TDS section while a certificate remains is rejected. Returned as numbers/dates in every supplier response.
- **Customer** (`POST/PATCH /api/customers`): `tcsApplicable`, `tcsSection` (`206C(1)`, `206C(1F)`, `OTHER`), `tcsRate` (0–20), `deductsTds`, `deductsTdsSection` (`194C`, `194Q`, `194J`, `194H`, `194I`, `194A`, `OTHER`). Section/rate required exactly when the flag is on.
- **Purchase bill** response `warnings`: valid / expired / not-yet-valid certificate notes when TDS is applied. **Sales invoice** create response now also returns `warnings` (TCS-flagged customer; customer deducts TDS).
- **Migration** `20261222100000_party_tax_settings` (new columns, two CHECK constraints). **Not synced to ERPNext:** the wrapper has no place for these fields and I cannot test an ERPNext here, so they live in this app's database only. Today's TDS amount on the bill is still whatever ERPNext computes from the section's rate.
- **Tests:** unit tests in `tax-rules.spec.ts`; e2e in `suppliers.e2e-spec.ts` and `customers.e2e-spec.ts`; OpenAPI snapshot regenerated.

Questions for the CA are CA_QUESTIONS rows 17–24.
