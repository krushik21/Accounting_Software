# Input Tax Credit (ITC)

## What it is
When you buy goods for your business and the supplier charges GST, that GST is **credit** you can subtract from the GST you owe on your own sales. Example: you buy fabric with ₹500 GST and sell shirts with ₹800 GST. You pay the government only ₹300.

So for a normal registered business **GST on purchases is not a cost**; it sits in an asset account ("GST input") until used.

## When you do NOT get credit
1. **Supplier is composition or unregistered**: no GST was charged, so no credit.
2. **Blocked credit (Section 17(5))**: some purchases never give credit even with a valid bill: motor cars (with exceptions), food and beverages, outdoor catering, club memberships, health or beauty services, works contract for immovable property, goods lost / stolen / given free, personal use. For these the GST becomes part of the cost.
3. **Conditions not met**: the bill is not in your GSTR-2B (supplier has not filed), you have not received the goods, or the time limit (30 Nov after the financial year) has passed.
4. Goods used for **exempt or non-GST** supplies: credit is reduced in proportion.

## What the app does
- Item flag **"Input tax credit blocked"** (`itcBlocked`) marks goods like these. Variants inherit it.
- Each purchase invoice line has `itcEligible`, defaulting from the item and overridable per bill. Ineligible GST is sent to ERPNext as non-claimable and treated as cost.
- Composition / unregistered suppliers produce no GST at all on the bill.

## Why it matters when you code
Never add GST into an item's cost unless the line is ineligible. Mixing the two overstates profit (credit claimed that should not be) or understates it.

## Confirm with your CA
- Which of your regular purchases fall under blocked credit.
- Whether you reverse credit for any exempt sales.

## How the GSTR-3B report treats credit (Reports > GST)

The figures come from the accounting books (India Compliance's "GSTR 3B Report"), one month at a time.

- **Credit you can claim** leaves out GST on lines marked "blocked": the report shows that separately ("GST you cannot claim") and it never reduces the tax you pay.
- A **debit note** takes back credit.
- **Reverse charge** is read from the bill's "Reverse charge" tick. That GST is shown as "Reverse-charge GST to pay in cash" and is not set off against the credit; the matching credit, if allowed, is in "credit you can claim".
- If credit is more than the sales GST the net is negative: "credit left over", carried to the next period.
- A bill or invoice that has not reached the books (waiting or failed) is **not** in the figures.
- To work the figures out, the books keep one "GSTR 3B Report" record per month. It holds figures only and posts nothing; opening the report again recalculates it.

So far these figures have been matched with the app's own documents for ordinary sales and purchases only. Blocked credit, reverse charge and credit notes have **not** been compared on real entries. It does not check the GSTR-2B statement or the time limit for claiming. **Confirm with your CA** before filing (questions 14, 15 and 40 in CA_QUESTIONS.md).
