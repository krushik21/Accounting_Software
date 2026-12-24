# Opening balances: bringing a client over from other software

## What it is, in everyday words
The day a business starts using the app it is not starting from zero. Customers already owe it money, it already owes suppliers, there is cloth on the shelves and money in the bank. Those amounts on day one are the **opening balances**. If they are not entered, every customer and supplier shows zero in the app and the app's books do not match the old ones.

Two words you will meet:
- **Bill-wise** means the dues are entered one unpaid bill at a time (number, date, amount), not as one total per party. Bill-wise is what lets the app age the dues, match a payment to the right bill and apply the 45-day MSME rule.
- **Trial balance** is a list of every ledger (bank, capital, loans, GST, customers, suppliers...) with its balance on one date. Its debits and credits are equal. A client's CA can print it from the old software.

## Why a business cares
- To collect from the right customers and pay the right suppliers from day one.
- The "Money to receive / to pay" report and the party balances are wrong without them.
- The balance sheet and the audit have to continue from the old books.
- Some limits run over a whole financial year, for example TDS on purchases of goods (section 194Q, see [04-tds.md](04-tds.md)). A client who starts mid-year has already bought from suppliers earlier in the year. Starting on **1 April** avoids this, and it also means there is no "profit so far" to carry over.

## What the app does today
The old **balances** come over; the old **history** does not. After the switch date the app shows each balance as one opening figure (unpaid bills stay one by one) and then every new entry.

| From the old books | How it goes in |
|---|---|
| Customers, suppliers, items | Import button (Excel / CSV) |
| Unpaid bills, cash, bank | Opening Balances page |
| Stock | Opening Balances page |
| Capital, loans, assets and most other ledgers | Journal Entries, kind *Opening* (typed or imported) |
| GST credit or GST payable | Journal Entries, kind *Opening* (note 13). In the books only: GSTR-3B does not use it |
| Income and expense so far (switching mid-year) | Journal Entries, a second *Opening* entry holding only these (note 13) |
| Advances paid or received | Receipts / supplier payments, ticked *from the old software* (note 14). GST or TDS already dealt with on them is not carried over |

When everything has been entered and matches the old trial balance, *Temporary Opening* shows zero. A full migration has not been tried yet. Switching on **1 April** means there is no profit so far to enter. **Confirm with your CA.**

## What can be imported now
Customers, suppliers and items, from an Excel or CSV file (the **Import** button on each screen). The file is checked first and nothing is saved until you confirm; rows with mistakes are left out and can be downloaded, fixed and uploaded again. Each saved row is checked and sent to the accounting books exactly like one typed on screen.

If the "GST type" cell is empty, a party with a GSTIN is taken as **Registered** and one without as **Unregistered**. Check this for composition, SEZ and overseas parties. **Confirm with your CA.**

## Unpaid bills, cash and bank (the Opening Balances page)
**What it is.** When a business starts on new software, some customers still owe it money, it still owes some suppliers, and it has cash and money in the bank. These are its *opening balances*.

**What the app does.**
- **Unpaid bills:** you enter the customer or supplier, the old bill number, bill date, due date and **only the amount still unpaid** (by hand or from Excel). Payments are then recorded against them as usual.
- **Cash and bank:** one balance for cash and one for each bank account, as on a date. A bank balance can be negative (overdraft).
- In the books each one is an **opening entry** balanced against the account *Temporary Opening*. It does not count as a sale, purchase, income or expense.
- They are left out of the sales and purchase registers, and no GST or TDS is put on them, because that was dealt with when the bill was first made in the old system.
- A bill is dated on its real old date, so ageing shows how old it is. If that year does not exist in the books yet, it is added.

**Careful.** Enter only bills that were **not** made in this app. A current sale entered here would be missing from GST returns.

*Temporary Opening* shows a balance until all the other balances (capital, assets, stock, loans) are brought over too. **Confirm with your CA.**

## Opening stock
**What it is.** The goods a business already has on the day it starts on new software.

**What the app does.** On the Opening Balances page (by hand or from Excel) you enter the item, warehouse, lot (only for lot-tracked items), quantity and purchase rate.
- The **quantity and rate** stay in the app's own stock ledger, so the goods can be sold.
- The books get **one money entry** per line: *Stock In Hand* against *Temporary Opening*, with no quantities. No GST.
- A wrong line can be cancelled, unless the goods are already sold.

**Important.** The books do not see quantities, so *Stock In Hand* does not go down when the goods are sold, and profit looks too high until a **closing stock entry** corrects it: count what is left, then use **Closing stock** on the Journal Entries page (note 13). **Confirm with your CA** how and how often.

Loans, assets, capital and other balances go in as an *Opening* journal entry (note 13).

## How much of the old books could come over (options, not decided)
| Level | What comes over | Catch |
|---|---|---|
| A. Dues only | Who owes the client and who the client owes | No proper balance sheet; stock and bank are typed in by hand |
| B. Open items (recommended) | Dues bill by bill, stock, bank and cash, and one balancing entry so the books tally | Old history stays in the old software |
| C. Full trial balance | B plus every other ledger (capital, loans, GST, TDS), and the profit so far if the client starts mid-year | Needs the client's CA to supply a trial balance; the most work |
| D. Full history | Every old invoice and payment | Huge effort and easy to get wrong; not recommended |

How the data could go in: typed on screens (fine for a few dozen parties), a spreadsheet upload with a preview that shows errors before anything is saved (recommended), or reading a Tally file (the most work; later, only if many clients use Tally).

## Idea for the dues: an opening bill / opening invoice
Each old unpaid item becomes one document with party, number, date, due date and amount, and **no items, no GST, no TDS and no stock**. It shows in Money to receive / to pay and is settled on the normal payment screen. In ERPNext it would go in as an opening entry, not as a normal invoice, so GST and TDS are not worked out again. A party can be on either side (for example a customer we owe an advance to).

**Why not just enter old bills as normal bills?** GST and TDS would be worked out again on documents the old software already reported, and the app's GST summaries are built from submitted documents, so they would count them a second time (not tested).

ERPNext has its own tools for opening entries (an opening-invoice tool and a journal entry marked "is opening"). That is general knowledge of ERPNext and **has not been tried through our wrapper**: test on a real ERPNext before building on it.

## Confirm with your CA
See [CA_QUESTIONS.md](CA_QUESTIONS.md) questions 28 to 31: yearly TDS limits for a client who switches mid-year, old bills entered as normal documents, the value of opening stock while stock is kept out of the accounts, and opening GST credit and TDS balances. Everything on this page about tax limits comes from secondary sources and is unconfirmed.
