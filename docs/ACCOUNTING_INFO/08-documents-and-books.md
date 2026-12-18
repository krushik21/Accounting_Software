# Documents and how they hit the books

## The buying flow
| Step | Document | Does it affect accounts? | In this app |
|---|---|---|---|
| 1 | **Purchase Order (PO)**: you ask the supplier for goods | No | App only |
| 2 | **Purchase Receipt (GRN)**: goods arrive | Stock only | App only; stock goes up |
| 3 | **Purchase Invoice (bill)**: the supplier's bill | **Yes**: expense / stock value, GST input, amount owed | App **and** ERPNext |
| 4 | **Debit Note**: you return goods or get a price cut after billing | **Yes** | App and ERPNext |
| 5 | **Supplier Payment** | **Yes**: bank down, amount owed down | App and ERPNext |
| - | Purchase Return | Stock only | App only; stock goes down |

## The selling flow
Sales Order (app only) → Delivery Note (stock down, app only) → **Sales Invoice** (ERPNext too) → **Customer Receipt** (ERPNext too). **Credit Note** is the seller's document for a return or price cut. Sales Return is the goods side, in the app only.

## Credit note vs debit note
Same event, two views. If you sell and the customer returns goods, **you** issue a **credit note** (reduces the customer's debt). On the buying side the same kind of event is recorded by **you** as a **debit note** (reduces what you owe the supplier). The GST law says the supplier issues the credit note; our debit note is your matching record.

## Why only invoices and payments go to ERPNext
ERPNext is used **only as the accounting engine** (ledger, GST amounts, tax returns) in this project. Orders, receipts, delivery and stock are managed in our app, because the stock rules are the business's own (decision ADR-017). Invoices created in ERPNext have `update_stock = 0`, so ERPNext never moves stock.

## Double entry in one paragraph
Every transaction is recorded twice, with equal debits and credits. Buying fabric on credit for ₹1,000 plus ₹50 GST: **Debit** Purchases ₹1,000, **Debit** GST Input ₹50, **Credit** Supplier (payable) ₹1,050. Paying the supplier: **Debit** Supplier ₹1,050, **Credit** Bank ₹1,050. You never write these entries yourself; ERPNext posts them from the invoice. You only need to know the sums must balance and that **a submitted document is never edited, only reversed** (open decision ADR-010 on how users correct mistakes).

## Money rules in code
- Use whole paise for arithmetic (`frontend/src/lib/money.ts`). Never add rupee floats.
- Round GST **per line to 2 decimals**; totals are the sum of the rounded lines.

## Confirm with your CA
- How you want mistakes corrected: cancel and re-enter, or reverse with a credit / debit note.
- How closing stock is valued and posted (FIFO or weighted average; monthly or yearly).
