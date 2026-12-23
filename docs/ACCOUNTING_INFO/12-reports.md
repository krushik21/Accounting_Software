# Reports: which come from where

## In everyday words
A **report** adds up records to answer one question: what did we sell, who owes us, how much tax is due.
The app has two sources:

- **Our database**: the documents typed into this app.
- **The accounting books (ERPNext)**: the debit and credit entries made from those documents.

A document that is still waiting to sync, or failed, is in our database but **not** in the books. An entry made directly in ERPNext is in the books but not in our database. That is why two similar reports can differ.

## From our database
Sales register, purchase register, money to receive / to pay, ageing, TDS, GSTR-1, GSTR-3B, HSN summary. Stock is on its own screen.

## From the accounting books
| Report | What it answers |
|---|---|
| Trial balance, profit and loss, balance sheet, general ledger | The books themselves |
| Day book | Every entry, date by date |
| Cash flow | Where money came from and went |
| Customer balances / supplier balances | Start balance, billed, paid, returned, still owed |
| Item-wise sales / purchases | Every item line with rate and tax |
| GST sales register / GST purchase register | Each line as used for GST: GSTIN, place of supply, HSN, taxable value, tax |
| HSN summary of purchases | Purchases grouped by product tax code |
| GST account balances | Input credit held and tax owed, account by account |

The app only shows what ERPNext calculates. The GST purchase register and HSN summary of purchases are asked for **by posting date**, not by the period in which the input credit is claimed.

The **HSN summary** from our database is **net**: credit notes and debit notes are taken off, in the period the note is dated.

## Warning when the books are behind
While a submitted or cancelled invoice, bill, note, receipt or payment has not reached accounting, the Reports screen lists it in a warning. Figures from the books are short until it syncs. A failed one needs **Retry sync** on the document.

Stock and order reports are **not** taken from ERPNext: the app sends it no orders, receipts, deliveries or stock.

## Confirm with your CA
- Do the GST registers from the books agree with GSTR-1 and GSTR-3B for a month, before you file?
- Should a credit or debit note reduce the HSN summary of the month it is dated (what the app does)?
- Should the purchase register follow the posting date or the input credit claim period?

Code: `erpnext-wrapper/src/reports/reports.service.ts` (`ERP_REPORTS`), `frontend/src/features/reports/config.ts`.
