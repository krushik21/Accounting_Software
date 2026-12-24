# Advances: money paid or received before the bill

## What it is, in everyday words
A customer pays ₹50,000 before you make the invoice, or you pay a supplier before their bill comes. That money is an **advance**. It is not a sale or a purchase yet: a customer's advance is money you owe back in goods or service, and a supplier's advance is money they owe you.

## Why a business cares
- The party's balance must show it, so nobody pays or collects twice.
- When the bill arrives, the advance is **set against** it and only the rest is paid.
- Tax can be due on the advance itself (below).

## What the app does
| Step | How |
|---|---|
| Record it | On a receipt or supplier payment, type it in **Advance (not against any bill)**. It can sit next to amounts paid against bills. |
| Set it against a bill later | Start another receipt / payment for the same party: the advances not yet used are listed; type how much to use on which bill. No money moves. |
| Advance from the old software | Tick **This advance is from the old software**: only the party balance is booked (no cash or bank), against Temporary Opening. |
| Undo | Cancel the receipt / payment that used it, then the advance itself. An advance in use cannot be cancelled. |

One advance can be set against one bill only once. To change the amount, cancel and enter the whole amount again.

In the books this uses ERPNext's Payment Reconciliation, and Unreconcile Payment to undo.

## GST on an advance
- **Goods:** no GST when the advance is received (notification 66/2017-Central Tax; secondary sources, unconfirmed). Leave *GST on this advance* as **None**.
- **Services** (job work, for example): GST is due when the money is received. Choose the rate. The amount typed **includes** the GST: ₹1,180 at 18% is ₹1,000 plus ₹180.
- The split (CGST + SGST or IGST) follows the customer's delivery address, as on an invoice.
- When the invoice is made and the advance is set against it, the part of the advance's GST that the invoice now charges is taken back, so it is paid once.
- It shows in GSTR-3B, and in the GSTR-1 screen under **GST on advances** (table 11).
- Such a receipt must be only an advance (no bills on the same receipt).
- Not handled: export advances, a receipt voucher document to give the customer, and refunding an advance.

## TDS your customer kept, when an advance pays the bill
A customer who deducts TDS may have paid you in advance. Example: invoice ₹1,00,000, advance ₹99,000, and ₹1,000 kept as TDS. No money is left to receive, but the ₹1,000 must still come off the invoice.
- Make a customer receipt, use the advance on the invoice and type the TDS in **TDS they deducted**. The total received is ₹0.
- The books move the TDS from what the customer owes to **TDS Receivable** (a journal entry), so the invoice is fully paid and the TDS shows in the TDS report.
- The TDS is dated on this receipt, not on the day the advance came. If the customer deducted it when paying the advance, the quarter in your Form 26AS can differ (CA question 60). Confirm with your CA.

## TDS on a supplier advance
TDS is due when you pay **or** book the bill, whichever comes first. So an advance for work, rent or fees can need TDS.

- Tick **Deduct TDS on this advance** (shown when the supplier has a TDS section). The amount typed is **before** TDS: ₹1,00,000 at 10% means ₹90,000 reaches the supplier and ₹10,000 is payable to the government.
- You do **not** set such an advance against a bill yourself. When you submit the supplier's next bill with TDS under the same section, the app sets it on the bill, and TDS is cut only on the amount the advance did not cover. The accounting books can only count the earlier TDS this way.
- So it cannot be used on a bill made before the advance, or on a bill with TDS switched off.
- The TDS report lists it (marked *Advance*) with its deposit date.
- TDS is cut on the advance even below the yearly limit of the section: ticking the box is your decision.
- It cannot be cancelled after the TDS deposit date (7th of the next month).

## Confirm with your CA
- Whether your advances are for goods or services (CA questions 53, 54).
- A mixed supply or an advance where the rate is not yet known.
- The receipt voucher you must issue, and GST when an advance is refunded.
- TDS on advances below the section's limit, and on an advance with GST inside it (CA questions 55, 56).
