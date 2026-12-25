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

## Cancelling and correcting (rule agreed 2026-12-18)
A **draft** can be cancelled freely. A **submitted** document is never edited; it is cancelled (when safe) or reversed with a note. Every cancel needs a **reason**, records who and when, and the document stays visible as "Cancelled" (its number is never reused).

| Document | Cancel allowed when | What the cancel does |
|---|---|---|
| PO / Sales Order | nothing received or delivered yet, no draft receipts or deliveries | closes the order |
| Purchase Receipt | not returned, not billed, and the goods are still in stock | takes the goods out of stock, re-opens the PO quantity |
| Delivery Note | not returned, not invoiced | puts the goods back in stock, re-opens the sales order quantity |
| Purchase / Sales Return | the goods can move back (they must still be in stock for a sales return) | reverses the stock movement |

Stock is never deleted: a cancel writes opposite lines in the stock ledger, so the history shows both.

**Books lock.** After you file a GST return, set "books locked until" to the last day of that period (Masters settings, `booksLockedUntil`). Nothing dated on or before that day can then be added or cancelled. This protects the figures you already reported to the government. Clear or move it when you need to. The date is checked when a draft is saved, again when it is **submitted** (so a draft saved before the lock cannot slip in later), and when a document is cancelled.

### Invoices, notes and payments (these also go to ERPNext)
If ERPNext refused a document and you then cancel it, the cancel takes the place of the failed send. It still asks ERPNext to look for the document first, in case it did arrive and only the reply was lost, and creates nothing if it finds none. A document stuck "Syncing" from before this rule clears with **Retry**.

- **Invoice:** you can cancel it directly **only on the day you made it**, and only if no payment and no debit/credit note exists against it and the books are open. After that day the right fix is a **debit note** (purchase) or **credit note** (sales) for the wrong part, plus a new correct invoice if needed. Why: the invoice may already be in a GST return, and editing history would make your returns disagree with your books.
- **Debit / credit note:** can be cancelled; the invoice balance and the note quantity come back.
- **Payment / receipt:** can be cancelled; the invoice becomes unpaid again. A **supplier payment** is blocked when the bill had TDS and the 7th of the following month has passed, because that TDS was probably already deposited with the government and reversing the payment would leave your TDS return wrong. The app does not record TDS deposits, so this date is an assumption. Ask your CA.
- A cancelled document is cancelled in ERPNext too (queued and retried like any sync).
- **Returns before and after the invoice:** if goods are returned **before** the invoice, a **sales invoice** can only take what the customer kept (delivered minus returned minus already invoiced). A **purchase bill** starts at what was kept but may go up to what was received, because the supplier's own invoice may still show the full quantity; a note appears above the kept quantity and a debit note corrects it. If the invoice already exists, a return changes **stock only** and the order, receipt and delivery counts stay as they are; raise a debit / credit note for the money (the return form says so). Whether a purchase bill should match the supplier's invoice and be corrected by a debit note is from secondary sources (CA question 25).
- **A note or payment bigger than what is owed:** a debit / credit note (or a payment) cannot push a bill below zero. The extra is **credit with the party**: ERPNext records it in the ledger, and the outstanding report shows it apart ("Credit with suppliers (they owe you)" or "Credit with customers (you owe them)"), worked out from each invoice (paid + notes minus what was payable), so cancelling a note or payment takes it away again. The submit box says how much of a note is more than what is owed.
- **Customer credit limit:** an invoice is refused if what the customer owes on submitted invoices, plus every other draft invoice of theirs, plus this invoice would pass their limit. It is checked when the draft is saved **and again when it is submitted** (drafts can change in between, and the accounting side may re-price a draft), one customer at a time so two people cannot both slip under it. Orders and deliveries do not count.
- **Using a party's credit:** only a note that is submitted and accepted by accounting (not a draft, or one still being sent) gives credit. on a new receipt or supplier payment, the screen shows "Credit this customer holds" (or "you hold with this supplier"). Enter how much to use and which open invoices it settles. **No money moves for the credit part**: ₹590 due with ₹200 credit means only ₹390 changes hands, and if the credit covers it all, no bank or reference is asked. Why a business cares: it is how a return is normally squared off with a regular customer or supplier, instead of paying a refund. In the books (ERPNext) the credit part is a journal entry that moves the amount from the credit note to the invoice (no income, expense or GST changes), and the money part is a normal payment; the app shows them as one receipt. Cancelling it gives the credit back. A credit note whose credit has been used cannot be cancelled until that receipt is cancelled. TDS cannot be recorded on a receipt with no money. Paying the credit back in cash (a refund) is not built. Confirm with your CA.
- **Sending to accounting in order:** a payment, debit note or credit note is held ("Waiting for invoice SINV-0005 to finish sending") until its invoice has finished sending to accounting, then it goes through on its own, instead of failing. A return saved as a draft counts against what is left to return, so a second draft that could not be submitted is refused when saved.
- **Dates in order:** a receipt or delivery cannot be dated before its order; a return cannot be dated before the receipt or delivery; a debit / credit note cannot be dated before its invoice; a payment or receipt cannot be dated before the invoice it settles. A supplier bill may be dated before the receipt (suppliers often bill at dispatch), so there is no rule between them. Documents dated in the future are still allowed (open question for the owner).
- **One set of goods, billed once:** a bill or invoice made from a receipt / delivery also counts against the order line that receipt came from, so billing the order afterwards (or the reverse) cannot bill the same goods twice. A bill cannot take more than the order has left, and an order with a bill (even a draft) cannot be cancelled: cancel the bill first. On the form, orders and receipts / deliveries appear only after you choose the customer or supplier; ticked orders and ticked receipts / deliveries are combined (an order none of the ticked receipts came from still brings its pending lines); a line whose rate differs from the order / receipt rate shows a warning.
- **Reference on a bank payment:** a payment or receipt by bank transfer, cheque or UPI must carry a **reference number** (cheque no., UTR or UPI reference) and its **date**; only cash may leave them out. ERPNext refuses a bank entry without them ("Reference No and Reference Date is mandatory for Bank transaction"), and the bank statement is matched on this number later. The form asks for both before saving, and the server refuses a save without them. This is ERPNext's rule, not a tax law; it comes from its behaviour and is not a CA matter. If accounting still refuses a saved payment, the list shows the reason on its row and a **Correct** button: you can fix the mode, bank account and reference (not the amount or what it settles; to change those, cancel it and record it again), and it is sent again.

**Confirm with your CA:** that direct same-day cancel of an invoice is acceptable (e-invoice rules may differ if you are required to issue e-invoices: an IRN can only be cancelled within 24 hours on the portal), and the TDS rule above. These come from secondary sources.

## One document, one entry in the books
If the books save a bill, note or payment but the reply is lost (a timeout, a restart), the app sends it again. Each one now carries the app's own id in its remarks (`[app …]`), so the second attempt finds the posted entry and uses it instead of booking it twice. Documents made before this change have no id in their remarks. This is bookkeeping safety, not a tax rule.

## Dates
A document (order, receipt, delivery, return, bill, invoice, note, payment) cannot be dated after **today** (India date); the server refuses it. Reason: a future-dated entry lands in a period that has not happened yet, so today's reports and GST month miss it. A supplier's bill date follows the same rule. Order delivery dates and payment due dates are meant for the future and stay free. Confirm with your CA if you ever need to record a post-dated cheque: it would be noted on the payment, not by dating the payment ahead.

## Closing an order
Sometimes the rest of an order never comes: you ordered 100 metres, got 60, and the supplier has no more. **Close order** (open the order and use the button) ends it. It works for a purchase or sales order that is partly received / delivered, or partly billed.
- Nothing more can be received or delivered from a closed order. What was already received or delivered can still be billed.
- No money or stock moves, and nothing goes to the accounting books: an order is only a record.
- Cancelling a receipt or delivery does not open the order by itself. **Open the order again** does.
- An order with a draft receipt or delivery cannot be closed, and an untouched order is cancelled instead.

## Money rules in code
- Use whole paise for arithmetic (`frontend/src/lib/money.ts`). Never add rupee floats.
- Round GST **per line to 2 decimals**; totals are the sum of the rounded lines.

## Type of customer or supplier
**In everyday words:** the legal shape of the business you deal with: a company, a partnership firm, a proprietorship (one owner trading under a business name) or a private individual.

**Why a business cares:** it matters for TDS rates and paperwork. The PAN shows it too (its 4th letter).

**What the app does:** it offers only the types ERPNext has: **Company, Individual and Partnership**. For a proprietorship choose **Individual**, because in law it is the owner personally. The app works out tax from the PAN and the settings you choose, not from this field.

**Confirm with your CA** that recording a proprietorship as Individual in the books is right.

## Confirm with your CA
- How you want mistakes corrected: cancel and re-enter, or reverse with a credit / debit note.
- How closing stock is valued and posted (FIFO or weighted average; monthly or yearly).

- **Goods sent back after the bill (debit note) or back from the customer (credit note):** a debit / credit note line can be ticked "goods went back / came back".
  The note fixes the money (GST is reduced in proportion, as for any note) and, with the tick, also moves your stock in the same step, so you do not need a
  separate return for the same goods. A return plus a note for the same goods would count them twice, so the app counts both against the same
  received (delivered) quantity. For a money-only problem (rate, discount) use the note without the tick and make no return. In GST law the
  supplier is the one who issues the credit note that reduces tax (section 34); our debit note is your record of the claim. Confirm with your CA.

- **Bill or invoice with no receipt / delivery note (direct):** the bill or invoice itself adds (bill) or removes (invoice) the goods in the warehouse you pick, so you do not need a
  separate receipt or delivery note. Services never move stock. This is stock only: GST, TDS and the accounts work exactly as before. If you try to receive the same goods again on
  the order, the app refuses it (and the other way round), so the goods are counted once. Confirm with your CA only if you value stock for the books (stock valuation is not built yet).
- **Goods back on a direct bill / invoice:** the debit (credit) note's "goods went back / came back" tick also works on a direct bill (invoice). The goods leave from (return to) the warehouse the bill itself used, and
  only if the bill really put them into stock. Stock only; the money side is the same as any debit / credit note.

## Where the books and backups are kept
**In everyday words:** the computer holding a business's accounts, and the spare copy of it.

**Why a business cares:** if the server fails and there is no copy, the books are gone. We also understand that companies must keep a daily backup of electronic books on a server in India (secondary sources; unconfirmed).

**What the app does:** nothing automatic yet. The plan is in `docs/DEPLOYMENT.md`.

**Confirm with your CA** (question 57).

## Deleting a company (built 2026-12-22)
**In everyday words:** an admin can remove a company from the app, but only while **nothing has been saved in it**: no items, parties, documents, stock or other records. Once anything is saved the app refuses, and says what is in the company. The admin has to type the company name to confirm.

**Why a business cares:** the books of a business have to be kept for years, whatever happens to the software. From general knowledge and secondary sources (**not checked against the law text or by a CA**): the Companies Act, 2013 (section 128) is usually quoted as keeping a company's books of account for at least 8 financial years, and the GST law (section 36 of the CGST Act) as keeping records for 72 months from the due date of the annual return for that year. Income-tax has its own period too. So a delete that could remove real books by a slip would be a risk for the client, and the app does not allow it.

**What the app does:** refuses to delete when any table that belongs to the company has rows, checked in every such table, so a table added later is covered too. A company with nothing saved is removed with its own settings, bank accounts, payment terms, lists and queued jobs, and the accounting service forgets its saved key. **The ERPNext site is not touched** (its books, if any, stay there until whoever looks after ERPNext removes the site).

**Owner's decision (2026-12-24):** a company with records can never be deleted, which is how the app already works.

**Confirm with your CA:** for how many years the books must be kept, and whether an "archive" (read-only, hidden from the list) is wanted for a client that has closed (CA question 32).
