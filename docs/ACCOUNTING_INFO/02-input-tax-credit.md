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

- **Credit you can claim** counts only purchase-bill lines marked claimable. GST on a line marked "blocked" is a cost: the report shows it separately ("GST you cannot claim") and it never reduces the tax you pay.
- A **debit note** takes back the credit of the bill line it corrects.
- **Reverse charge** is read from the bill itself (the "Reverse charge" tick), not from the supplier. The GST on those bills is shown as "Reverse-charge GST to pay in cash" and is not set off against the credit; the matching credit, if allowed, is in "credit you can claim".
- If credit is more than the sales GST the net is negative: "credit left over", carried to the next period.

The report is a working figure from this app's own records. It does not check the GSTR-2B statement, the time limit for claiming, or the rule-42/43 reversals. **Confirm with your CA** before filing (questions 14 and 15 in CA_QUESTIONS.md).
