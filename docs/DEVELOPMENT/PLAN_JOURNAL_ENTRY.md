# Plan: Journal Entry (JV) module

Status: **phase 1 built (steps 1 to 4)**. Written 2026-12-24.

## 1. What it is
A journal entry records money moving between accounts when there is no bill, invoice, receipt or payment behind it: salary, bank charges, a loan taken or repaid, depreciation, money the owner puts in, closing stock, and old balances from previous software.

Every entry has a date, a note and two or more lines. Each line has one account and either a **debit** or a **credit**. Total debit must equal total credit.

## 2. What standard software does

| Feature | ERPNext | Zoho Books | TallyPrime | Our plan |
|---|---|---|---|---|
| Many lines, debit = credit | Yes | Yes | Yes | Phase 1 |
| Automatic number | Yes | Yes | Not checked | Phase 1 |
| Draft, then post | Yes | Yes ("Published") | Not checked | Phase 1 |
| Kinds of entry | Many ("Entry Type") | Not checked | Journal, Contra, Payment are separate | Phase 1: Journal, Contra, Depreciation, Opening |
| Reverse an entry on a chosen date | Yes | Yes | Not checked | Phase 1 |
| Templates | Yes | Not checked | Not checked | Phase 2 |
| Repeat every month | Not checked | Not checked | Not checked | Phase 2 |
| Attach a file (voucher, bill photo) | Yes | Not checked | Not checked | Phase 2 |
| Customer / supplier on a line | Yes, required on receivable / payable accounts | Not checked | Not checked | Phase 3 |
| Cost centre / project | Yes | Not checked | Not checked | Later |
| GST adjustments by JV | Yes (manual) | Not checked | Yes ("Stat Adjustment") | Phase 3, after CA advice |

"Not checked" means the research did not confirm it either way.

## 3. Scope

**Phase 1 (the first working module)**
- List, add, view, edit a draft, post, cancel, reverse.
- Accounts read from ERPNext; add a new account, add a group, turn an account into a group.
- Opening entry (old balances: loans, assets, capital).
- Excel / CSV import with a check before saving.

**Phase 2:** templates, repeating entries, attachments, a closing-stock helper that fills the amount from the app's stock.

**Phase 3:** customer / supplier lines (write-offs, set-off), GST payment and set-off, TDS adjustments.

**Not in scope:** foreign currency, cost centres, projects, inter-company entries.

## 4. Where the work lives

| Part | Our app | ERPNext |
|---|---|---|
| Screens, import, checks before saving | Yes | No |
| The entry, its status, who did what | Yes (our copy) | The accounting entry |
| Chart of accounts | Reads it | Holds it |
| Ledger balances, trial balance, profit and loss, balance sheet | Shows them | Calculates them |

Data is only ever entered in our app. Flow: save here → queued → accounting service (`erpnext-wrapper`) → ERPNext → "Synced", or the reason it failed with **Retry**. This is the same outbox used for bills.

## 5. Screens
- **Journal entries** (new menu item under Transactions): number, date, note, amount, status, sync status; filter by date and account.
- **New entry:** date, kind, note, reference number and date (optional, both or neither); a table of lines (account, debit, credit, line note); running totals and the difference; "Save draft" and "Post".
- **View:** the lines, history (created, changed, posted, cancelled, by whom), "Cancel", "Reverse".
- **Accounts:** pick-list grouped by type, with "Add account" (name, parent group, type), "Add group" (name, parent group) and "Make this a group".
- **Import:** columns `Entry, Date, Account, Debit, Credit, Note` and an optional `Kind`. Rows with the same `Entry` value make one entry; an entry is saved whole or not at all, as a draft. The first note of an entry is also the entry's note.
- **Opening entry:** the *Temporary Opening* side is added by the app, on screen and in an import.

## 6. Rules

| Rule | Why |
|---|---|
| At least two lines; each line has debit or credit, not both, above zero | Basic bookkeeping |
| Total debit = total credit | Basic bookkeeping |
| Date not in the future, not on or before the books lock date | Same as other documents |
| Only ledger accounts, not group headings | ERPNext refuses groups |
| No receivable or payable accounts (phase 1) | ERPNext needs a party; use bills and payments |
| No GST tax accounts (phase 1) | A JV does not reach GST returns the way a bill does |
| Opening entry: no income or expense accounts | ERPNext refuses them |
| Opening entry: no customer, supplier, cash, bank or stock accounts | Opening Balances already covers them; this avoids counting twice |
| *Temporary Opening* only as the other side of an opening entry | It should end at zero |
| A posted entry is never edited or deleted | Keeps the history; correct it by cancel or reverse |

**Cancel and reverse.** Cancel removes the effect on the original date and is allowed only while that period is not locked. Reverse makes a new, linked entry with the sides swapped on a date you choose, so it works after a period is locked.

**GST consequence.** An expense with GST (rent from a registered landlord, for example) entered as a JV would not give input tax credit in the returns. It must be a purchase bill. The screen should say so.

## 6a. Account groups
An entry is posted to an **account**; accounts sit inside **groups**. Groups are added and changed only through our app.

| Group a textile firm may want | Under |
|---|---|
| Provisions, Creditors for Expenses | Current Liabilities |
| Reserve & Surplus | Equity |
| Manufacturing Expenses, Salaries & Wages | Direct Expenses |
| Secured Loans, Unsecured Loans | Already exist as **accounts** under Loans (Liabilities): turn into groups, then add each lender inside |

These are suggestions for a user to create, not created automatically. Schedule numbers and a Trading / Profit & Loss layout in that order are not part of this plan.

## 7. Database (our app, PostgreSQL)

All three tables carry `company_id` and join the company filter in `PrismaService`, and the "company has records" check.

**journal_entries**

| Column | Type | Rule |
|---|---|---|
| id | uuid | primary key |
| company_id | uuid | required, FK companies |
| code | text | required, unique per company (`JV-0001`), numbered like other documents; deleted drafts leave gaps |
| posting_date | date | required |
| kind | enum JOURNAL, CONTRA, DEPRECIATION, OPENING | required |
| narration | varchar(500) | required |
| reference_no | varchar(100) | optional |
| reference_date | date | only with reference_no |
| total | decimal(14,2) | required, > 0 once posted |
| status | enum DRAFT, SUBMITTED, CANCELLED, DELETED | default DRAFT |
| version | int | default 1, +1 on every change |
| client_request_id | uuid | required, unique per company |
| reversal_of_id | uuid | optional, FK journal_entries; unique among entries not CANCELLED or DELETED |
| erp_name | text | set by sync |
| sync_status, sync_error | as other documents | |
| created_by_id, submitted_by_id, cancelled_by_id | uuid | FK users |
| created_at, updated_at, submitted_at, cancelled_at | timestamptz | |
| cancel_reason | varchar(500) | required when cancelled |

Indexes: `(company_id, code)` unique, `(company_id, client_request_id)` unique, `(company_id, posting_date desc)`, `(company_id, status)`.

**journal_lines**

| Column | Type | Rule |
|---|---|---|
| id | uuid | primary key |
| company_id | uuid | required |
| journal_entry_id | uuid | required, FK, deleted with the draft's old lines |
| line_no | int | unique per entry |
| account_name | text | required (ERPNext account) |
| account_type, root_type | text | copied when saved |
| debit, credit | decimal(14,2) | default 0; database CHECK: both >= 0 and exactly one > 0 |
| note | varchar(200) | optional |

Indexes: `(journal_entry_id, line_no)` unique, `(company_id, account_name)`.

**journal_changes** (audit trail, insert only; no update or delete path in the app)

`id, company_id, journal_entry_id, action (CREATE | EDIT | DELETE | SUBMIT | CANCEL | REVERSE | SYNC_RETRY), changed_by_id, changed_at, before jsonb, after jsonb`. Index `(journal_entry_id, changed_at)`. Written in the same transaction as the change.

No accounts table: ERPNext stays the only list. Because an entry remembers the account by name, **accounts cannot be renamed** in phase 1; they can be disabled.

## 8. API (our backend, `/api`)

Same as the rest of the app: signed-in user, `X-Company-Id`, standard success and error envelope. Phase 1 allows ADMIN only.

| Method and path | Request | Success | Errors |
|---|---|---|---|
| `GET /accounts` | `?search=&includeDisabled=` | tree of groups and accounts | 503 |
| `POST /accounts` | `{ name, parentGroup, isGroup?, accountType? }` | 201 account | 400, 409 name used, 503 |
| `POST /accounts/make-group` | `{ account }` | account | 409 has entries or is used by the app, 503 |
| `POST /accounts/disable` | `{ account, disabled }` | account | 409 has a balance or is a company default |
| `GET /journals` | `?page&pageSize(<=100)&search&status&from&to&account&kind` | page of entries | 400 |
| `GET /journals/:id` | | entry, lines, history | 404 |
| `POST /journals` | `{ clientRequestId, postingDate, kind, narration, referenceNo?, referenceDate?, lines[] }` | 201 draft; the same `clientRequestId` again returns the first one | 400, 409, 503 |
| `PATCH /journals/:id` | same fields + `version` | draft | 404, 409 not a draft or changed by someone else |
| `DELETE /journals/:id` | `?version=` | 204 (status DELETED) | 409 not a draft |
| `POST /journals/:id/submit` | `{ version }` | entry, sync PENDING | 400 rules, 409 locked date |
| `POST /journals/:id/cancel` | `{ version, reason }` | entry | 409 still syncing, has a reversal, or date locked |
| `POST /journals/:id/reverse` | `{ clientRequestId, date }` | 201 draft | 409 already reversed, not posted, or is itself a reversal |
| `POST /journals/:id/retry-sync` | | entry | 409 nothing to retry |
| `GET /imports/journals/template`, `POST /imports/journals` | file, `?save=` (as other imports) | result per row; at most 500 rows | 400 |

Limits: 2 to 100 lines; amounts up to 999,999,999,999.99 with two decimals. Errors use the app's codes (`VALIDATION_FAILED` with the field and line, `NOT_FOUND`, `DUPLICATE`, `CONFLICT_STATE`, `ENGINE_UNAVAILABLE`, `FORBIDDEN`).

Accounts are checked against ERPNext when a draft is saved and again when it is posted. If ERPNext cannot be reached, both answer 503 and nothing is saved.

```json
POST /api/journals
{
  "clientRequestId": "7b0c1f3e-6d0a-4f8e-9a53-1c2f4b8d9e10",
  "postingDate": "2026-12-24",
  "kind": "JOURNAL",
  "narration": "December salary",
  "lines": [
    { "account": "Salary - NFT", "debit": "40000.00" },
    { "account": "Savings - NFT", "credit": "40000.00" }
  ]
}
```

## 8a. Status and sync

| Situation | What happens |
|---|---|
| Draft | Stays in our app; nothing is sent |
| Posted | Saved with a sync job in one transaction; screen shows Syncing |
| ERPNext down | Retried automatically with growing waits (existing worker, 8 tries), then Failed with Retry |
| ERPNext refuses the entry | Failed at once, reason shown. The entry can be cancelled (never reached the books) and entered again |
| Cancel while still syncing | Refused; try again when it finishes |
| ERPNext refuses a cancel | Entry shows "Cancel failed" with the reason and Retry. Until it succeeds the amount is still in the books, and the screen says so |
| Same job sent twice | The service finds the entry by our id and does not make a second one |
| Reverse | A normal new entry, linked to the original |

## 9. Accounting service and ERPNext

| Service endpoint | ERPNext |
|---|---|
| `GET /accounts`, `POST /accounts`, `POST /accounts/make-group` | `Account` (`is_group`; convert to group) |
| `PUT /journal-entries/:ref` (draft stays with us; only posted and cancelled are sent) | `Journal Entry`: insert, submit, cancel |

Points found by reading ERPNext's code (version installed here):
- `Entry Type` values to use: *Journal Entry*, *Contra Entry*, *Depreciation Entry*, *Opening Entry* (with `is_opening = Yes`). *Bank Entry* is avoided because it forces a reference number.
- Income and expense lines **need a cost centre**: send the company's default.
- Receivable / payable lines need `party_type` and `party` (phase 3).
- A reference date needs a reference number.
- The India GST add-on asks for the company GSTIN when a GST account is used (matters in phase 3).
- With ERPNext's own stock tracking off (our setup), a stock account can be used in a JV (tried 2026-12-24).
- Our own id goes in the remarks, so a retry does not make a second entry (as for bills).
- A date in a year the books do not have yet: add the year, as opening bills do.

## 10. Effect on reports
Posted entries show by themselves in the general ledger, trial balance, profit and loss and balance sheet, because those come from ERPNext. They do **not** appear in GST returns, sales or purchase registers, or money to receive / pay (phase 1).

## 11. Legal points to keep (secondary sources, unconfirmed)
Companies (not proprietorships or partnerships) must use software that keeps an **audit trail** of every change, with the date, and that cannot be switched off (Companies (Accounts) Rules, rule 3(1), from 1 April 2023). `journal_changes` covers this for journals; the other documents need the same review. How long records must be kept was not confirmed. See CA questions 46 to 50.

## 12. Testing
- Backend: double submit, two people editing, every status change, audit rows,
- Backend: balance and account rules, lock date, draft / post / cancel / reverse, one company cannot see another's, import grouping.
- Accounting service: the fields sent, cost centre, no second entry on retry.
- A real run in a test company: post, cancel, reverse, and compare the trial balance before and after.

**Tried in ERPNext on 2026-12-24** (test company, rolled back, nothing saved): post, draft, cancel, reverse, contra, depreciation and opening entries; new groups and accounts inside them; turning Secured / Unsecured Loans into groups. Refused as expected: unbalanced, posting to a group, expense in an opening entry, payable account without a supplier, Bank Entry without a reference number.

## 13. Order of work (each its own pull request)
1. Accounts list, "Add account", "Add group" and "Make this a group".
2. Database, journal API, ERPNext posting, cancel and reverse.
3. Screens.
4. Import and opening entries.

## 14. Questions for the owner
1. Is one approver enough, or should one person enter and another post? (Today there is only the ADMIN role.)
2. Should cancel be allowed on any unlocked day (planned), or only the day it was made, as bills are?
3. Is leaving GST accounts out of phase 1 acceptable? It means GST payment to the government cannot be recorded until phase 3.

## Sources
- [ERPNext: Journal Entry](https://docs.frappe.io/erpnext/journal-entry), [party rows](https://docs.frappe.io/erpnext/journal-entry-party-rows-and-large-entries)
- [Zoho Books: reverse journals](https://www.zoho.com/in/books/help/accountant/reverse-journals.html)
- [TallyPrime: journal vouchers in GST](https://help.tallysolutions.com/docs/te9rel66/Tax_India/gst/jvs_in_gst.htm)
- [ICAI journal: audit trail requirements](https://cajournal.icai.org/article-details/audit-trail-requirements-responsibilities)
