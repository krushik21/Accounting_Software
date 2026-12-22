# Questions for the CA (one list, ask once)

Every point in these notes that comes from secondary sources, or any rule the app assumes, is listed here so you can ask your CA in one sitting.

**How to use:** ask the CA, write the answer under "Answer", set Status to `Answered`, and tell Claude so the app and the notes can be corrected. **Claude adds a row here whenever it needs a tax or accounting answer** (rule in the project `CLAUDE.md`). Newest questions go at the bottom.

| # | Topic | Question | Why we ask / what the app does now | Status | Answer |
|---|---|---|---|---|---|
| 1 | Cancel invoice | Is it acceptable to cancel a sales or purchase invoice directly on the same day it was made (no payment, no note)? Is a credit/debit note plus a new invoice the right correction after that day? | App allows direct cancel only on the creation day, otherwise note + new invoice (ADR-010). | Open | |
| 2 | E-invoice | If we must issue e-invoices, an IRN can only be cancelled on the portal within 24 hours. Do we need e-invoicing, and should the app block direct cancel after that? | App does not model IRN at all. | Open | |
| 3 | TDS deposit | After a supplier bill with TDS, we assume the TDS is deposited by the 7th of the next month (30 April for March). Is that right, and may a payment be cancelled after it? | App blocks cancelling a supplier payment after that date; it cannot see real deposits. | Open | |
| 4 | Books lock | Should the "books locked until" date be set to the end of the month/quarter whose GST return is filed? Who may change it? | App has one company date; any admin can change it. | Open | |
| 5 | Returns and notes | A supplier bills what it shipped and we return goods later: is a debit note (not reducing the billable quantity) the correct treatment? | App lets the bill cover the received quantity; returns are settled by debit note. | Open | |
| 6 | Quantity tolerance | Is it fine to accept a bill or receipt slightly above the order (settings tolerance %)? Any limit you advise? | Default 0%, max 20%, per company. | Open | |
| 7 | GST rates | Please confirm the current GST slabs (0/5/18/40 and 0.25/3 for special goods) and the HSN rates used for textiles. | Taken from public sources (GST 2.0, from 22 Sep 2025). | Open | |
| 8 | TCS / 206AB | We understood TCS 206C(1H) and the higher-rate section 206AB were removed from 1 Apr 2025. Correct? | App does not apply them. | Open | |
| 9 | TDS rules | Confirm sections and rates used (194C, 194J, 194H, 194I, 194Q, 194A), the 20% no-PAN rate (206AA) and the threshold handling. | Rates entered from secondary sources. | Open | |
| 10 | RCM and ITC | Confirm reverse charge cases (s.9(3)/9(4)), when ITC is allowed on RCM, and the blocked-credit cases (s.17(5)). | App follows the notes in 02 and 03. | Open | |
| 11 | MSME | Confirm the 45-day payment rule (s.43B(h)) and how it affects our books and tax. | App warns on MSME suppliers. | Open | |
| 12 | Customer TDS | Customers may deduct TDS from our receipts: how do we claim it (Form 26AS) and book the receivable? | App records customer TDS on receipts and treats it as settling the invoice. | Open | |
| 13 | Stock | Is negative stock ever acceptable in our books, and how should we value stock (rate used)? | App blocks negative stock unless the company setting allows it. | Open | |
| 14 | GSTR-3B figures | The app's GSTR-3B report: output tax minus claimable credit (only lines marked claimable, minus debit notes), with reverse-charge GST shown as a separate cash payment. Is this the right layout for filing, and which table (3.1, 4A, 4B) does each figure go in? | Report shows these figures for you to compare with the portal; it does not file anything. | Open | |
| 15 | ITC checks | Before claiming credit, should the app compare with GSTR-2B (supplier has filed), the 180-day payment rule, and rule 42/43 reversals? | None of these checks exist yet; credit is claimed on every submitted bill line marked claimable. | Open | |
| 16 | TDS report | The TDS report lists supplier bills where TDS was held back, by section, with deposit date (7th of next month, 30 April for March), and the TDS customers held back. Is the base (bill value before GST) right, should debit notes reduce it, and do you need deposit tracking (challan number, date) in the app? | Shows what is due, not what was paid. Debit notes are not netted. | Open | |
| 17 | 194Q | Our turnover: does 194Q (0.1% above ₹50 lakh per seller) apply to us as buyer? Should we check "previous-year turnover over ₹10 crore" in the app? | App has no check; TDS happens only if the supplier carries a 194Q section. | Open | |
| 18 | Income-tax Act 2025 | From 1 Apr 2026 TDS is under s.393 of the Income-tax Act 2025. Which section names and Form 26Q wording should the app and the TDS report show? | Section names come from ERPNext and may still read 194C, 194Q etc. Rates assumed unchanged. | Open | |
| 19 | RCM self-invoice | On purchases under reverse charge from an unregistered supplier, must we raise a self-invoice? A payment voucher too? | App does not create either; the bill is the only record. | Open | |
| 20 | RCM and ITC | Is ITC on RCM taken in the month the tax is paid in cash? Any case where we should not claim it? | App shows RCM as a separate cash payment in GSTR-3B; no timing check. | Open | |
| 21 | TDS on advances | If we pay a supplier an advance before the bill, must TDS be cut then (earlier of credit or payment)? | App deducts only when the bill is booked. | Open | |
| 22 | Lower-deduction certificate | We store the supplier's s.197 certificate (number, rate, dates) and show a note on the bill. Should the app apply the certificate rate by itself, and how do we track the amount limit on the certificate? | Note only. The TDS amount is whatever ERPNext computes from the section rate. | Open | |
| 23 | GST rounding | Should the invoice carry a "round off" line to the rupee, or is paise-level GST fine? | App keeps paise on each line. | Open | |
| 24 | TCS | Do we ever sell scrap, waste or other goods where TCS s.206C(1) applies, and at what rate? Is 206C(1H) really off for us from 1 Apr 2025? | Customer can be flagged for TCS (section, rate); the invoice shows a reminder; the app does not compute or book TCS. | Open | |
