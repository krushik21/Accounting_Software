# Daily billing: kasar, cash discount, rate difference, invoice numbers, printing

## Kasar (settlement write-off)
**What it is:** the small balance nobody chases. A bill is ₹1,00,000, the customer pays ₹99,800 and both sides agree it is settled. The ₹200 is kasar.

**Why a business cares:** without it the bill stays "partly paid" for ever and the outstanding report is full of tiny amounts.

**What the app does:** each bill on a receipt or payment has a **Kasar** box (and "Write off the remaining ₹x"). It settles the bill, moves no money and goes to the **Kasar** ledger under Indirect Expenses. A receipt of ₹0 with only kasar writes a balance off later. On the supplier side it is an amount they let us off, booked as a reduction on the same ledger.

## Cash discount
**What it is:** "2% off if you pay within 10 days". Given at the time of payment, not printed as a lower price on the bill.

**What the app does:** payment terms can carry a discount % and a number of days. A receipt or payment dated within those days of the invoice offers **Apply 2% cash discount**, worked on the bill total including GST. The amount can be changed. It posts to the **Cash Discount** ledger.

## Rate difference and claims
**What it is:** the price was agreed lower after billing (₹2 a metre on 500 m), or the party claims for a stain or short quality. No cloth comes back.

**What the app does:** tick **Rate difference or claim only** on a credit or debit note, then enter the difference per unit and the quantity it applies to (for a lump sum: quantity 1, the sum as the difference, if the line rate allows it). The amount and GST reduce in proportion; quantity and stock do not change. All notes on one line together can never exceed what the line was billed for. In the books the note is not an ERPNext "return" (that would count the quantity as returned): it is posted on its own and then set against the bill.

## Invoice numbers
**What it is:** GST wants invoices numbered in an unbroken series, at most 16 characters.

**What the app does:** the number the accounting books give (for example `SINV-26-00014`) is the invoice number everywhere, on screen and on paper. Job-work (majuri) invoices have their own series (`JW-26-00001`), chosen with **Number series** on the invoice. Credit notes take a number from the sales series. Documents made before this change keep their old numbers. A cancelled invoice leaves a gap. A deleted draft gives its number back to the next one if it was the newest, and leaves a gap otherwise.

## Paise and rounding
Totals keep their paise (₹223.46) in the app and in the books. ERPNext would round each invoice to the whole rupee by default; the app switches that off, because the two sides then disagreed and a payment of the exact amount was refused. Write small differences off with kasar.

## Printing
A submitted sales invoice or credit note has **Print / PDF**: ERPNext's "GST Tax Invoice" format with HSN, GST split, the company's bank details and logo (both set in Company settings). A credit note is titled "Credit Note". The app keeps its own copy of ERPNext's format and letterhead: the originals cut the paise off "Paid Amount" and label a credit note "Sales Invoice". A short invoice can still run to two pages. The printed credit note for a rate difference does not name the original invoice.

## Confirm with your CA
All unconfirmed (our own reading and secondary sources); see CA questions 61 to 67.
- No GST reduction on kasar or a cash discount given after billing.
- Reducing GST on a rate-difference note, its time limit, and whether it must name the original invoice.
- Gaps in the number series, and the separate job-work series.
- SAC code and GST rate for weaving job work.
