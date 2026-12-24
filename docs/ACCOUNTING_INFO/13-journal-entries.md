# Journal entries (JV)

**What it is.** A record of money moving between accounts when there is no bill, invoice, receipt or payment: salary, bank charges, a loan, depreciation, the owner putting money in. Each entry has lines; every line is a **debit** or a **credit**, and the two totals must be equal.

**Why a business cares.** Without it the profit and the balance sheet are incomplete.

**What the app does.** On the **Journal Entries** page an entry is saved as a **draft**, then **posted** to the books. A posted entry is never edited: it is **cancelled** (removed from its date, only while that period is not locked) or **reversed** (a new entry with debit and credit swapped, on a date you choose). Every step is recorded with who did it and when. Customer, supplier and GST accounts are refused: use bills and payments for those. The one exception is an **Opening** entry, which takes GST accounts (see below).

## Opening GST balances
**In everyday words:** GST paid on old purchases and not yet used up (input tax credit) and GST collected on old sales and not yet paid are balances a business carries with it when it changes software.

**Why a business cares:** without them the balance sheet does not match the old books.

**What the app does:** in an Opening entry, a credit brought forward is a **debit** on the *Input Tax* account (CGST, SGST or IGST); GST still to be paid is a **credit** on the *Output Tax* account. They change the books only. The app's GSTR-3B is worked out from bills and invoices, so it does **not** set the old credit against this month's tax, and nothing is sent to the GST portal: the portal's own credit ledger is what you actually pay from.

**Confirm with your CA** that the figures match the portal's credit ledger on the switch date (CA question 31).

**Accounts and groups.** Entries are posted to an *account* (Salary, HDFC loan); *groups* only hold accounts together. The **Accounts** page lists them and can add an account or group, turn an unused account into a group, and disable an account with no balance. Accounts the software posts to itself (tax, bank, cash, company defaults) cannot be changed there.

**Old balances (opening entry).** When you move from other software, loans, fixed assets and capital are brought in by a journal entry of kind *Opening balances*. You give only the account, the amount and the side; the app adds the other side on *Temporary Opening*. When every old balance is in, *Temporary Opening* should be zero: if it is not, something is missing or typed wrong. Money customers owe you, bills you owe, cash, bank and stock are **not** entered here but on the **Opening Balances** page.

**Excel / CSV import.** **Import** on the Journal Entries page takes rows with *Entry, Date, Account, Debit, Credit, Note* and, optionally, *Kind*. Rows with the same *Entry* value make one entry, taken whole or not at all. Imported entries are **drafts**: nothing reaches the books until you post each one. The same entry uploaded twice is refused.

**Careful.** An expense with GST should be a purchase bill, not a journal entry, or its tax credit will not reach the GST returns.

**Audit trail.** From secondary sources, unconfirmed: companies must keep a dated history of every change in their accounting software.

**Confirm with your CA.**
