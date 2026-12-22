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
| 17 | TDS Receivable ledger | Customer-deducted TDS is booked to an asset ledger "TDS Receivable" created under Tax Assets (account type Tax). Is that the right place and type, or should it sit elsewhere (for example under Loans and Advances) so the Form 26AS matching and the income-tax set-off are easy? | Created under Tax Assets - <company code>, type Tax. | Open | |
