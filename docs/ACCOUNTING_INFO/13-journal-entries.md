# Journal entries (JV)

**What it is.** A record of money moving between accounts when there is no bill, invoice, receipt or payment: salary, bank charges, a loan, depreciation, the owner putting money in. Each entry has lines; every line is a **debit** or a **credit**, and the two totals must be equal.

**Why a business cares.** Without it the profit and the balance sheet are incomplete.

**What the app does.** The journal engine is built (no screen yet). An entry is saved as a **draft**, then **posted** to the books. A posted entry is never edited: it is **cancelled** (removed from its date, only while that period is not locked) or **reversed** (a new entry with debit and credit swapped, on a date you choose). Every step is recorded with who did it and when. Customer, supplier and GST accounts are refused: use bills and payments for those.

**Accounts and groups.** Entries are posted to an *account* (Salary, HDFC loan); *groups* only hold accounts together. The **Accounts** page lists them and can add an account or group, turn an unused account into a group, and disable an account with no balance. Accounts the software posts to itself (tax, bank, cash, company defaults) cannot be changed there.

**Careful.** An expense with GST should be a purchase bill, not a journal entry, or its tax credit will not reach the GST returns.

**Audit trail.** From secondary sources, unconfirmed: companies must keep a dated history of every change in their accounting software.

**Confirm with your CA.**
