# Reports: which come from where

## In everyday words
A **report** adds up records to answer one question: what did we sell, who owes us, how much tax is due.
The app has two sources:

- **Our database**: the documents typed into this app.
- **The accounting books (ERPNext)**: the debit and credit entries made from those documents.

A document that is still waiting to sync, or failed, is in our database but **not** in the books. An entry made directly in ERPNext is in the books but not in our database. That is why two similar reports can differ.

## Read profit and the balance sheet with care
- **Unsold stock is not counted.** Every purchase is booked as a cost when the bill is entered, and stock is kept outside the books. Until closing stock is entered, profit is too low by the value of what you still hold, and the balance sheet does not show that stock.
- **Cash or bank below zero** usually means the starting balances were never entered in the books.

Confirm with your CA (questions 30 and 41).

## From our database
No report. The stock screen and the dashboard's sales figures still come from our database (ERPNext holds no stock quantities).

## From the accounting books
| Report | What it answers |
|---|---|
| Sales register / purchase register | Every invoice, bill and note with its GST |
| TDS to deposit and to claim | TDS held back from suppliers, and by customers (note 04) |
| Money to receive / money to pay | Each unpaid document and how old it is |
| Ageing: customers / suppliers | What is owed, by age |
| HSN summary of sales / of purchases | Quantity, value and GST by product tax code |
| GSTR-1 | Your sales split into the parts of the return (B2B, B2C, credit notes, HSN). The list of document numbers used is not included |
| GSTR-3B (one month) | Tax on sales less input credit: what to pay. Note 02 |
| Trial balance, profit and loss, balance sheet, general ledger | The books themselves |
| Day book | Every entry, date by date |
| Cash flow | Where money came from and went |
| Customer balances / supplier balances | Start balance, billed, paid, returned, still owed |
| Item-wise sales / purchases | Every item line with rate and tax |
| GST sales register / GST purchase register | Each line as used for GST |
| GST account balances | Input credit held and tax owed, account by account |

Where a report names a document, the app adds **Our number** (for example PINV-0001) beside the books' own number (PINV-26-00014).

**Dues differ by paise:** the books round each invoice to whole rupees, the Sales and Purchases screens do not.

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
