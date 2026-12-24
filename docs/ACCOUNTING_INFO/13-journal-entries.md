# Journal entries (JV)

**What it is.** A record of money moving between accounts when there is no bill, invoice, receipt or payment: salary, bank charges, a loan, depreciation, the owner putting money in. Each entry has lines; every line is a **debit** or a **credit**, and the two totals must be equal.

**Why a business cares.** Without it the profit and the balance sheet are incomplete.

**What the app does.** There is no journal screen yet (plan: [PLAN_JOURNAL_ENTRY.md](../DEVELOPMENT/PLAN_JOURNAL_ENTRY.md)). The app makes journal entries only for opening cash, bank and stock value.

**Accounts and groups.** Entries are posted to an *account* (Salary, HDFC loan); *groups* only hold accounts together. The **Accounts** page lists them and can add an account or group, turn an unused account into a group, and disable an account with no balance. Accounts the software posts to itself (tax, bank, cash, company defaults) cannot be changed there.

**Careful.** An expense with GST should be a purchase bill, not a journal entry, or its tax credit will not reach the GST returns.

**Audit trail.** From secondary sources, unconfirmed: companies must keep a dated history of every change in their accounting software.

**Confirm with your CA.**
