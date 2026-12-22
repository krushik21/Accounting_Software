# Document life cycle: what can be done at each step (purchase first, then sales)

Status: **agreed by the owner (22 Dec 2026) and built in the PR that adds this file.** "Today" = what the app does now (read from the code on 2026-12-22).
Items marked **DECIDE** are open. Sales uses the same table with the names in section 4.

## 1. The chain (purchase)

```
Purchase order (PO) -> Purchase receipt (PR) -> Purchase bill (PINV) -> Payment (PAY)
                          |                          |
                    Purchase return (PRET)      Debit note (DN)
                    (goods go back: stock)      (money correction)
```

## 2. The pattern (applies to every document, purchase and sales)

1. **Draft**: can be submitted or deleted. Nothing else can be made from it. (Editing a draft is not built yet.)
2. **Submitted**: the next document can be made from it **while quantity is left**. When all of it is used up, that next step is **closed** for this document.
3. **Cancel**: only when nothing depends on it. If something does, the message says what to cancel first (the dependent document, then this one).
4. **Bill / invoice cancel** is allowed only on the day it was made, with no payment and no note. After that: correct with a **debit / credit note**.
5. **Which fix to use**: goods were wrong or went back = **return** (moves stock) and then a note for the money. Only the money is wrong (rate, price difference, discount) = **note only**, no return.
6. A cancelled or deleted document is closed for everything.

## 3. Purchase: what is open or closed

| Document | State | Open (you can) | Closed (you cannot), and why |
|---|---|---|---|
| **Order** | Draft | Submit, delete | Receive, bill, cancel (nothing to cancel yet) |
| | Submitted | Receive (all or part), bill, cancel | Cancel is closed once anything is received or billed (even a draft receipt or bill) |
| | Partly received / Received | Receive the rest, bill what is not billed | Cancel |
| | Billed in full | (nothing new) | Bill again, cancel. Hidden from the bill form |
| | Cancelled | (nothing) | Everything |
| **Receipt** | Draft | Submit, delete | Return, bill |
| | Submitted | Return (up to what is left), bill (what is not billed), cancel | Cancel is closed if a return or a bill (even draft) exists |
| | Fully billed | Return (goods going back), or a debit note with the goods ticked | Bill again, cancel |
| | Fully returned | Bill what is left (nothing if all returned) | Return again |
| | Cancelled | (nothing) | Everything. Takes its stock back |
| **Return** | Draft | Submit, delete | |
| | Submitted | Cancel (puts stock back) | A second draft return over the quantity left is refused at save |
| | Cancelled | (nothing) | |
| **Bill** | Draft | Submit, delete | Payment, debit note |
| | Submitted, unpaid | Pay, debit note, cancel (same day only) | Cancel after the day it was made |
| | Partly paid | Pay the rest, debit note | Cancel (payment exists) |
| | Paid in full | Debit note (money correction) | Pay again, cancel |
| | Cancelled | (nothing) | Everything |
| **Debit note** | Draft | Submit, delete | |
| | Submitted | Cancel | Over what the bill was for (refused) |
| **Payment** | Draft | Submit, delete | |
| | Submitted | Cancel (blocked after the 7th of next month when TDS was cut) | |
| | Sent to accounting and refused | Correct mode / bank / reference and send again | Change amount or what it settles |

Dependencies that make a step wait: a payment, debit note or credit note waits until its bill has finished sending to
accounting. Documents cannot be dated before the one they follow. Books-lock dates close everything dated inside them.

## 4. Same table for sales (names only change)

| Purchase | Sales |
|---|---|
| Purchase order | Sales order |
| Purchase receipt (stock in) | Delivery note (stock out; must have the stock) |
| Purchase return | Sales return (stock back in) |
| Purchase bill | Sales invoice (checked against the customer's credit limit) |
| Debit note | Credit note |
| Supplier payment (TDS held back) | Customer receipt (customer may deduct TDS) |

## 5. Decisions (22 Dec 2026)

1. **Billed goods leave the return form (22 Dec 2026, owner).** A receipt (delivery) that is fully billed (invoiced) is not listed in the
   return form and the server refuses a return on billed goods. A partly billed one is listed and only the unbilled quantity can be returned.
   Goods that are already billed go back with a debit (credit) note with the goods ticked (point 3). Labels on the list: "not billed yet",
   "partly billed" (sales: "not invoiced yet", "partly invoiced").
2. **Money-only problems**: the return form says "raise a debit / credit note and no return". A return is for goods going back.
3. **Debit / credit note with goods ticked (built).** On a bill made from a receipt (invoice from a delivery) a note line can say how much of
   its quantity is goods that physically went back / came back. Submitting the note then takes them out of / puts them back into stock, in the
   receipt's (delivery's) warehouse, and counts them as returned on that receipt (delivery) line, so a return and a note together can never
   send back more than was received. Drafts are counted at save (a second draft that could not be submitted is refused). Cancelling the note
   reverses the stock and the returned quantity (refused if the goods were already sold on). On a direct bill (no receipt) or direct invoice (no delivery) the tick works too: goods leave from / return to the warehouse the bill / invoice itself used; it is refused if that document never moved stock (older documents: record their stock first in Inventory).
4. **Greyed buttons**: Cancel is greyed out, with the reason as a tooltip, when the table says it is closed (goods already received, a bill
   exists, a return exists, a payment or note exists, bill older than the day it was made).

## 6. Still open
- ~~Direct bill / invoice with no receipt / delivery does not move stock~~ — built 22 Dec 2026: the document moves stock itself (warehouse required; older ones listed in Inventory). Receiving the same order line afterwards (or billing straight from a line already received) is refused, so goods are never counted twice.
- **Edit a draft:** built for orders, receipts / deliveries and returns (22 Dec 2026). Bills, invoices, notes and payments are still delete-and-retype (`docs/PENDING.md` section A, item 1).
