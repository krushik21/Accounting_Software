# Document life cycle: what can be done at each step (purchase first, then sales)

Status: **proposal for the owner to agree.** "Today" = what the app does now (read from the code on 2026-12-22).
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
| | Fully billed | Return (see DECIDE 1) | Bill again, cancel |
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

## 5. Decisions needed

1. **Closed receipts in the return form.** Today a receipt that is fully billed and fully paid is still offered for a return,
   with a warning to also raise a debit note. Options: (a) keep, with labels "Billed" / "Billed and paid" in the list (recommended:
   real goods can still go back); (b) hide closed receipts (goods sent back after payment then have no way out of stock until a
   stock adjustment exists).
2. **Money-only problems** should say "use a debit note, no return". Add that hint on the return form.
3. **Direct bill / invoice with no receipt / delivery** does not move stock (see `docs/PENDING.md` section 1).
4. **Edit a draft** is not built (section A of `docs/PENDING.md`).
