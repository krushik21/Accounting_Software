# TDS: tax deducted when you pay suppliers

## What it is
TDS (Tax Deducted at Source) is **Income Tax**, not GST. When a business pays certain suppliers (contractors, professionals, brokers, landlords...), the law makes it **hold back a small percentage** and deposit it with the government in the supplier's name. The supplier is paid the rest and later claims the held-back amount as already-paid tax (it shows in their Form 26AS / AIS).

Example: you owe a contractor ₹1,00,000 and the TDS rate is 1%. You pay the contractor ₹99,000 and the government ₹1,000.

## Why the business cares (the "benefit")
There is no direct profit; it is **compliance and risk**:
- If you should have deducted TDS and did not, the expense can be **disallowed 30%** in your income-tax return (s.40(a)(ia)), you pay **interest**, and a **penalty** equal to the tax can apply.
- Doing it correctly keeps the expense fully deductible and your books clean.
- The supplier gets credit, which keeps good relations.

## Sections (the "TDS section" on a supplier)
The section is the law's paragraph that says what kind of payment it is. Typical ones; rates are approximate and change, so check:

| Section | Payment | Typical rate | Note |
|---|---|---|---|
| 194C | Contractors, job work, transport | 1% individual/HUF, 2% others | Limit per payment and per year |
| 194J | Professional / technical fees | 10% (technical 2%) | |
| 194H | Commission, brokerage | 2% | |
| 194I | Rent (building 10%, machinery 2%) | | |
| 194Q | **Purchase of goods** above ₹50 lakh in a year from one supplier | 0.1% on the excess | Only if **your** turnover last year > ₹10 crore |
| 194A | Interest (other than banks) | 10% | |

Most trading purchases of goods do **not** need TDS unless 194Q applies. Job work (dyeing, stitching, processing done by others) usually falls under 194C.

## Key rules to remember
- **No PAN = higher rate** (20%, s.206AA). That is why a supplier with a TDS section must have a PAN.
- TDS is deducted on the amount **excluding GST** if GST is shown separately on the invoice. (App check for this is planned, not built.)
- Deducted at the **earlier of** credit to the account or payment.
- Deposit by the **7th of the next month**; file the quarterly return (Form 26Q); give the supplier **Form 16A**. The company needs a **TAN** for this.

## What the app does
- Supplier master stores a **TDS section** (from the ERPNext tax-withholding categories) and requires a PAN with it.
- On a purchase bill, TDS defaults **on** when the supplier has a section; the user may switch it off, which creates a warning. A supplier without PAN also creates a warning.
- The TDS amount reduces what is payable to the supplier and is a liability to the government until deposited.

**Where the section list comes from:** the app copies the sections from ERPNext the first time TDS is used in a company, and picks that company's **TDS Payable** account (the account that holds tax you deducted and still owe the government). You can change the account; a chosen one is never replaced.

**Advances.** TDS can also be cut while paying an advance; see [14-advances.md](14-advances.md). The next bill under the same section takes the advance up, so TDS is not cut twice.

**What is still to pay on a TDS bill** is the bill's value less the TDS. (Until 2026-12-24 the app took the TDS off twice; bills saved before then should be checked.)

## Confirm with your CA
- Which section applies to each supplier type you use (job work, transport, commission).
- Whether 194Q applies to your company (turnover over ₹10 crore) and the exact rate and limits for this year.
- Lower-deduction certificates (s.197): stored on the supplier, but the app only shows a note (see below).
- From 1 April 2026 the 194-series moved into section 393 of the Income-tax Act 2025; rates were said to be unchanged. Ask your CA which wording the returns need (CA_QUESTIONS row 18).

## Lower-deduction certificate (s.197)
**What it is:** a supplier whose real tax is lower than the normal TDS can ask the tax officer for a certificate fixing a lower rate (or nil) for a financial year, up to an amount. The buyer must then deduct at that rate.
**Why a business cares:** cutting the full rate when a certificate exists takes the supplier's cash for nothing; ignoring an expired certificate under-deducts and the company becomes liable.
**What the app does:** the supplier form stores certificate number, rate, valid-from and valid-to (all four, and only with a TDS section). When a bill deducts TDS, the response carries a note saying the certificate is in force, expired or not yet started. The app does **not** apply the rate or track the amount limit on the certificate; the TDS amount comes from ERPNext's section rate. **Confirm with your CA** (CA_QUESTIONS rows 22).

## The TDS report (Reports > TDS)
**What it is:** one page for the monthly chore. It lists, for a date range, (1) every supplier bill where we held back TDS, grouped by section, with the supplier's PAN, the taxable value, the TDS amount and the **date to deposit by**; and (2) the TDS our customers held back from their payments to us, which is credit we claim later.

**Why a business cares:** TDS held back from suppliers is the government's money, due by the 7th of the next month (30 April for March). Late deposit costs interest. TDS customers hold back is a tax credit worth chasing: it shows in Form 26AS only if the customer deposits it.

**What the app does:** the report comes from the accounting books (ERPNext), like the other reports, and shows our own bill and payment numbers beside the figures.
- **Held back from suppliers:** ERPNext's "Tax Withholding Details". TDS cut on an advance stays under the advance payment; the bill that uses the advance shows only the extra TDS it cut, so nothing is counted twice.
- **Held back by customers:** ERPNext's TDS reports do not list this, so it is read from the "TDS Receivable" account. Old balances brought over at the start are not counted.
- A bill or receipt that has not reached the books yet is not in the report (Reports warns about these). A TDS entry made straight in the books shows with the books' own number.

It does **not** yet record that the TDS was deposited, so it shows what is due, not what is already paid. The base is the bill value before GST.

**Confirm with your CA:** the deposit dates, what a debit note on a TDS bill should do to the TDS (not tested), and whether the quarterly return (26Q) needs any column we do not show. See CA_QUESTIONS row 16.

**TDS entered by journal voucher.** Some TDS has no supplier bill, for example TDS on salary. A voucher that adds to **TDS Payable** now appears in the report (section "Journal voucher", showing the voucher's note), and counts in "TDS to deposit". It has **no supplier, PAN or section**, so a return cannot be filed from that line alone. Where there is a supplier, enter a purchase bill with TDS instead. A voucher that only pays the government is not counted. Confirm with your CA how each such line is returned.
