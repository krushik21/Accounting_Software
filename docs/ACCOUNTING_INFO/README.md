# Accounting info for developers

This folder explains the accounting and tax ideas behind the software, in plain language, for people who write code but are not accountants. Each topic has its own file. Read the one you need before you touch the matching code.

> **How far to trust this:** it is written from public sources (law summaries, tax-portal articles, ERPNext / India Compliance docs), not from a Chartered Accountant. Rates, limits and dates change every Budget. Each file ends with **"Confirm with your CA"** items. Where a file and your CA disagree, your CA wins; then fix the file.

## Topics

| File | What it explains |
|---|---|
| [01-gst-basics.md](01-gst-basics.md) | GST in one page: CGST / SGST / IGST, rates, HSN, GST categories of parties |
| [02-input-tax-credit.md](02-input-tax-credit.md) | ITC: why a buyer cares about GST on a bill, and when credit is blocked |
| [03-reverse-charge-rcm.md](03-reverse-charge-rcm.md) | RCM: when the buyer, not the seller, pays the GST |
| [04-tds.md](04-tds.md) | TDS: tax the business deducts when paying suppliers; sections, rates, penalties |
| [05-customer-tds-and-tcs.md](05-customer-tds-and-tcs.md) | TDS that customers deduct from us, and TCS |
| [06-place-of-supply-and-exports.md](06-place-of-supply-and-exports.md) | Which state's tax applies; SEZ; exports and LUT |
| [07-msme-payment-rule.md](07-msme-payment-rule.md) | The 45-day rule for small suppliers (s.43B(h)) |
| [08-documents-and-books.md](08-documents-and-books.md) | PO, receipt, invoice, credit / debit note, payment; debit and credit basics; what goes to ERPNext |
| [09-glossary.md](09-glossary.md) | Short meanings: GSTIN, PAN, TAN, HSN, SAC, GSTR-1, 3B, 2B, e-invoice, e-way bill... |
| [10-how-the-app-applies-it.md](10-how-the-app-applies-it.md) | Which code decides what (file pointers) |
| [11-opening-balances.md](11-opening-balances.md) | Opening balances for a client moving over from other software: what they are, what the app does today (nothing), options |
| [12-reports.md](12-reports.md) | Which reports come from the accounting books, what still comes from our database, and why they can differ |
| [13-journal-entries.md](13-journal-entries.md) | Journal entries (JV): debit, credit, when to use one |
| [14-advances.md](14-advances.md) | Advances paid and received, GST on service advances, TDS on supplier advances |
| [15-billing-settlement.md](15-billing-settlement.md) | Kasar, cash discount, rate-difference notes, invoice numbers and printing |
| [CHANGELOG.md](CHANGELOG.md) | What changed in these notes and when |

## The rule (for every developer and for Claude)

Whenever you add or change anything that involves tax, GST, TDS, RCM, ITC, TCS, MSME, place of supply, accounting documents or any accounting term:

1. Update the matching topic file here **in the same PR**. Add a new file (and a row in the table above) for a new topic.
2. Write for a developer: first what it is in everyday words, then why a business cares, then what the app does, then **Confirm with your CA**.
3. Add a line to [CHANGELOG.md](CHANGELOG.md) with the date and what changed.
4. If you are unsure about a legal point, write it down as "unconfirmed" instead of leaving it out.
**Questions for your CA:** all in one list, [CA_QUESTIONS.md](CA_QUESTIONS.md).
