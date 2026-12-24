# Prompt for generating test cases

Copy everything below the line into Claude or ChatGPT.

---

You are a senior QA engineer who also knows Indian accounting and GST/TDS as a senior accountant does. Write test cases, with exact expected results, for the accounting software described below. Test only what is described. Do not invent screens, fields or features. Where the description does not settle what should happen, write the case, put **CONFIRM** in the expected result and say what question to ask.

## 1. The product
Indian accounting software for businesses (first users: textile traders and manufacturers), used by many client companies. Each company's data is separate. The web app holds masters, orders, goods movement and stock. ERPNext is the accounting engine behind it: bills, invoices, notes, payments and journals are sent to it, and all reports come from it. Only one user role (Admin) exists. Currency is INR. Financial year is April to March.

Every record sent to accounting has a sync status: Pending, Success or Failed (with a reason and a Retry). A customer, supplier or item that is not yet Success cannot be chosen in buying or selling.

## 2. Modules

**Sign-in:** email and password, sign out. After 5 wrong passwords the account is locked for 15 minutes.

**Companies:** create a company; setup steps with a progress checklist (details, connect the accounting site with its address and key, test the connection, business setup such as bank, payment terms and groups, which is optional and can be done later); "Create ERPNext Site" button; change the key later; retry a failed company setup; choose and switch between companies; delete a company by typing its name (refused once it has any saved record). Records cannot be bought or sold until the company is ready in accounting.

**Dashboard:** customers owe you, you owe suppliers, GST to pay this month, sales this financial year (after credit notes, with GST), a monthly sales and purchases chart (before GST), and the 8 latest invoices and bills.

**Company and settings:** company with GSTIN and state; books start date; bank accounts; warehouses; customer and supplier groups; territories; units; payment terms (groups and lists can be added, edited, deleted if unused, and default ones imported); a readiness banner for what is missing; default accounts for bank transfer, cheque and UPI; default customer group and territory; export LUT number; MSME Udyam number; TDS sections (loaded from accounting) and the TDS payable account. Invoice print bank account and terms can be saved, but there is no invoice printing.

**Company switches (test each both off and on):**
- Require a purchase order for a purchase bill (on: a direct bill is refused).
- Require a sales order for a sales invoice (on: a direct invoice is refused).
- Supplier bill number must be unique per supplier.
- Allow negative stock.
- "Receipt over order %", "Bill over received %", "Delivery over order %": how much more than the order or receipt is allowed. 0 means never more.
- "Books locked until" date.

**HSN/SAC:** one list shared by all companies. Code is 6 or 8 digits. Each code has GST rate rows with a valid-from date and an optional price band (rate can differ by date and by price per unit). Bands on the same date must not overlap. Slabs: 0, 0.25, 3, 5, 12, 18, 28, 40%.

**Items:** name (1 to 140 characters, no < > " \), type Goods or Service, item group, stock unit and other units, HSN (required), can buy, can sell, input tax credit blocked, lot tracking, variants by attribute, standard buying and selling rate. Variants: one main item with attributes (for example colour, width) creates option items. An item can have extra units with a conversion factor. Services never move stock.

**Suppliers:** name, type (Company, Individual, Partnership), group, GST category (Registered Regular, Composition, Unregistered, SEZ, Overseas, UIN holder, Deemed Export, Tax Deductor), GSTIN (format, state code and check digit are validated), PAN, addresses, bank accounts, MSME type and credit days, TDS section (needs PAN), lower-deduction certificate (number, rate, from, to: all four or none, only with a TDS section; it only shows a warning).

**Customers:** name, type, group, territory, GST category, GSTIN, PAN, billing and shipping addresses, contacts, credit limit, "deducts TDS" with section (194C, 194Q, 194J, 194H, 194I, 194A, Other), TCS settings (section and rate; only a warning, TCS is not calculated).

**Disable and retry:** customers, suppliers and items can be disabled and enabled (a disabled one cannot be used). A record the accounting side refused shows the reason, can be corrected and retried.

**Inventory screen:** stock balance by item, warehouse and lot, and every stock movement.

**Excel/CSV import:** customers, suppliers, items, unpaid old bills, opening stock, journal entries. File is checked first, nothing is saved until confirmed, bad rows can be downloaded and uploaded again.

## 3. Buying flow
Purchase Order → Purchase Receipt (goods in) → Purchase Invoice (bill) → Supplier Payment. Also Purchase Return (stock only) and Debit Note (money).

Allowed routes, all must be tested:
1. PO → Receipt → Bill → Payment
2. PO → Bill (no receipt) → Payment
3. Receipt (no PO) → Bill → Payment
4. Direct Bill (no PO, no receipt) → Payment
5. Payment as advance first → Bill later → advance set against bill

## 4. Selling flow
Sales Order → Delivery Note (goods out) → Sales Invoice → Customer Receipt. Also Sales Return (stock only) and Credit Note (money). The same five routes exist on this side.

## 5. Rules for documents
- States: Draft → Submitted → Cancelled. A submitted document is never edited. Numbers are never reused. Every cancel needs a reason.
- Orders, receipts, delivery notes and returns can be edited as drafts. Bills, invoices, notes and payments cannot be edited yet: delete the draft and make a new one.
- Draft moves no stock and no money. Submit does.
- No future dates. A receipt or delivery cannot be before its order; a return not before the receipt or delivery; a note not before its bill or invoice; a payment not before the bill or invoice it settles.
- Nothing dated on or before "books locked until" can be added or cancelled.
- Partial receipt, partial delivery and partial billing are allowed. Several orders can go into one receipt or delivery. Several orders, receipts or deliveries can go into one bill or invoice. Never more than what is left plus the allowed over-percentage, and the same goods can never be received or billed twice through two routes.
- A direct bill or invoice line for goods needs a warehouse (and a lot for lot-tracked items); submit moves the stock. A line that came from a receipt or delivery moves no stock again.
- Selling or returning more than the stock is refused unless negative stock is allowed. A lot-tracked line needs a lot; going out needs a lot that warehouse holds.
- A rate different from the order or receipt shows a warning.
- With the unique-number switch on, the same supplier bill number cannot be used twice for one supplier.
- Every order, receipt and invoice line has item, unit, quantity and rate. A bill also has the supplier's bill number and date, and payment terms that give the due date.
- Returns before the invoice: a sales invoice takes only what the customer kept; a purchase bill starts at what was kept but may go up to what was received. Returns after the invoice change stock only; money needs a debit or credit note.
- A debit or credit note line can be ticked "goods went back / came back", which also moves stock. A return plus a ticked note for the same goods is counted against the same quantity.
- Customer credit limit: an invoice is refused if unpaid submitted invoices + other drafts + this one pass the limit. Checked at save and at submit. Orders and deliveries do not count.

Cancel rules:
| Document | Cancel allowed when |
|---|---|
| PO / Sales Order | nothing received or delivered, no draft receipt, delivery, bill or invoice against it |
| Purchase Receipt | not returned, not billed, goods still in stock |
| Delivery Note | not returned, not invoiced |
| Return | goods can move back |
| Bill / Invoice | only on the day it was created, with no payment and no note against it; later, use a note |
| Debit / Credit Note | allowed, unless its credit has already been used |
| Payment / Receipt | allowed; a supplier payment of a TDS bill is blocked after the TDS deposit date |

## 6. Payments and settlement
- One payment or receipt can settle many bills or invoices, each fully or partly; one bill can be settled by many payments.
- Modes include cash and bank. Non-cash needs a reference number and date.
- Amount against a bill cannot be more than what it still owes. Money not put against any bill is an **advance**; it can sit on the same payment as bill amounts.
- An advance is later set against a bill on a new payment or receipt with no money moving. One advance can be set against one bill only once. An advance in use cannot be cancelled: cancel the user first.
- A debit or credit note bigger than what is owed leaves **credit** with the party, shown separately in dues. It can be used against a later bill or invoice (money part and credit part on one screen). Only a submitted and synced note gives credit. Paying it back as a refund is not built.
- A bank, cheque or UPI payment that accounting refuses shows the reason and a Correct button: mode, bank account and reference can be changed, not the amount or what it settles.
- Bill and invoice states to cover: Unpaid, Partially paid, Paid.

## 7. GST
- Each bill line can be marked whether input tax credit is claimable; an item marked "credit blocked" is never claimable. Reverse charge comes from the supplier setting or is chosen on the bill. Check the effect on GSTR-3B.
- Purchases: supplier in same state → CGST + SGST (half each); other state or SEZ → IGST. Unregistered and Composition → no GST. Reverse charge → GST calculated but not added to what the supplier is owed. Overseas supplier → bill refused.
- Sales: place of supply is the delivery state (else billing state). Same state → CGST + SGST; other state or SEZ → IGST. Overseas → zero-rated, needs the LUT number, else refused.
- GST is rounded per line to 2 decimals. Totals are the sum of lines. The books may round a document total to whole rupees, so dues can differ by under ₹1.
- Advance for goods: no GST. Advance for services: GST is included in the amount (₹1,180 at 18% = ₹1,000 + ₹180), on a receipt that is only an advance; it is taken back when the invoice uses the advance. Export advances are not handled.

## 8. TDS
- **On suppliers:** a supplier with a TDS section has TDS switched on by default on the bill (can be switched off, with a warning). Calculated on the value **without GST**. What is owed to the supplier = value + GST − TDS.
- It applies only above the section's limit (single bill or total of the year). Sample sections: Contractors (others) 2%, single ₹30,000, year ₹1,00,000; Professional fees 10%, ₹50,000; Rent on land/building 10%, ₹50,000 and ₹6,00,000; Commission 2%, ₹20,000; Technical fees 2%, ₹50,000. How earlier bills are treated when the year limit is first crossed: CONFIRM.
- **TDS on a supplier advance** (tick box): the amount typed is before TDS (₹1,00,000 at 10% → ₹90,000 paid, ₹10,000 TDS). The advance is set automatically on the next TDS bill of the same section, and TDS is cut only on the uncovered part. It cannot be used on a bill made earlier or with TDS off.
- **By customers:** typed on the receipt per invoice. Cash + TDS cannot exceed what the invoice owes; TDS not above 20% of the invoice value before GST; cannot be entered on a receipt with no money.
- TDS deposit date: 7th of next month, 30 April for March.
- MSME (Micro or Small) with more than 45 credit days shows a warning.

## 9. Journal entries, accounts, opening balances
- Journal entry: Draft → Posted. Debit total must equal credit total, at least two lines. Posted entries are cancelled or reversed, never edited. A reversal cannot be reversed. Customer, supplier and GST accounts are refused, except GST accounts in an Opening entry.
- Accounts page: add account or group, turn an unused account into a group, disable an account with zero balance. System accounts (tax, bank, cash, defaults) cannot be changed.
- Closing stock: enter date and value of goods on hand; the difference from the Stock In Hand balance is saved as a draft entry.
- Opening balances and moving from old software: section 9A.

## 9A. Moving from old software (transfer of balances to our books)
A client switches on one date. Old **balances** come over, old **history** does not. Test this in detail, by hand entry and by Excel/CSV.

**Order:** company ready → HSN → items, customers, suppliers (imported) → unpaid bills → cash and bank → opening stock → other ledgers → advances → income and expense so far (only when switching mid-year) → check.

| Old balance | Where it goes in | What it posts (other side is always Temporary Opening) |
|---|---|---|
| Customer's unpaid bill | Opening Balances page | Dr customer |
| Unpaid supplier bill | Opening Balances page | Cr supplier |
| Cash in hand | Opening Balances page | Dr Cash |
| Each bank account | Opening Balances page | Dr bank (Cr if overdrawn) |
| Stock | Opening Balances page | Dr Stock In Hand |
| Capital, loans, assets, other ledgers | Journal entry, kind Opening | the side you give |
| GST credit / GST still to pay | Journal entry, kind Opening | Dr Input Tax / Cr Output Tax |
| Income and expense so far | a second, separate Opening journal entry | the side you give |
| Advance received or paid | receipt / supplier payment, ticked "from the old software" | customer / supplier only, no cash or bank |

Rules:
- **Unpaid bills:** one row per bill: party, old bill number, bill date, due date (empty = bill date, never before it), only the amount still unpaid (at least 0.01). The same old bill number cannot be entered twice for one party. The party must be active and already in accounting. No GST, no TDS, no items, no stock. Not in the sales or purchase registers, GSTR-1 or GSTR-3B. They do show in dues, ageing (by the old date), party ledger and trial balance. They can be paid partly or fully like any bill, together with new bills, with customer TDS on receipts CONFIRM.
- **Cash and bank:** one opening balance for cash and one per bank account; cancel to enter again. Cash cannot be negative; a bank can.
- **Opening stock:** item, warehouse, unit, lot, quantity, purchase rate, date (empty = books start date). Goods only, not a service and not a main item with variants (enter each variant). Lot needed only for lot-tracked items. Only once per item + warehouse + unit + lot; cancel to redo; cancel refused when the goods are already sold (unless negative stock is allowed). Quantity stays in the app; the books get the value only, so selling does not reduce Stock In Hand until a closing stock entry.
- **Dates:** not in the future, not on or before "books locked until". Old bill dates may be before the books start date.
- **GST brought forward** changes the books only; GSTR-3B does not set it off.
- **Old advances:** GST or TDS already dealt with on them is not carried over.
- **Check at the end:** every customer and supplier total, cash, bank, stock value and each ledger match the old trial balance, and Temporary Opening is zero. If not zero, something is missing or wrong.
- **Import files:** download the template; file is checked first and nothing is saved until confirmed. Dates are DD-MM-YYYY. Unpaid bill columns: party name, Bill number, Bill date, Due date, Unpaid amount. Stock columns: Item, Warehouse, Unit, Lot number, Quantity, Rate, As on date. Journal columns: Entry, Date, Account, Debit, Credit, Note, Kind. Test duplicate rows, unknown names, wrong dates and uploading the same file twice.
- A wrong opening bill: how it is removed or corrected after the day it was entered: CONFIRM.

**Required worked example:** one client switching on 1 April and one switching on 1 October, each with a full old trial balance (customers, suppliers, cash, bank with overdraft, stock, loan, capital, fixed asset, GST credit, one advance each way). Show every entry, the Temporary Opening balance after each step (ending at zero), then the first receipt, first supplier payment, first sale from opening stock, closing stock, and the resulting trial balance, profit and loss and balance sheet.

## 10. Reports
All take a date range or as-on date, only for the selected company, with CSV and PDF download: sales register, purchase register, money to receive, money to pay, ageing of customers and of suppliers (0-30, 31-60, 61-90, over 90 days), item-wise sales and purchases, GSTR-1, GSTR-3B (one month), HSN summary of sales and purchases, GST sales and purchase registers, GST account balances, TDS to deposit and to claim, trial balance, profit and loss, balance sheet, general ledger, day book, cash flow, customer and supplier ledger summary. Documents not yet synced are missing from reports and a warning lists them. Stock balance and stock movements are on the Inventory screen.

## 11. Not built (do not write pass cases for these)
E-invoice, e-way bill, stock valuation, TCS calculation, TDS deposit/challan tracking, imports from overseas suppliers, editing bills/invoices/notes/payments, refund of an advance or credit, receipt voucher, journal templates and recurring entries, extra user roles.

## 12. What to produce

**Step 1.** A coverage matrix: rows = modules and flows, columns = create, validate, edit, delete, disable, submit, cancel, partial, full, return, note, payment, tax, stock, reports. Then stop and wait for me to say "next".

**Step 2.** Test cases one module at a time (stop after each module), in this order: sign-in and companies, company settings (each switch off and on), dashboard, masters, imports, inventory, buying, selling, returns and notes, payments and advances, GST, TDS, journals, moving from old software (section 9A), reports, cross-module chains.

Each test case is one table row:
`ID | Module | Title | Type (positive / negative / boundary / cross-flow) | Priority | Preconditions | Steps | Test data | Expected result | Expected stock change | Expected accounting entry (Dr / Cr) | Expected report effect`

Rules:
- Use real numbers and calculate every amount: value, CGST, SGST, IGST, TDS, net payable, what is left, stock quantity before and after.
- Make test data valid (GSTIN with a matching state code and check digit, PAN with the right 4th letter) and clearly made up. State the company's state and use both same-state and other-state parties.
- For every refusal, give the rule that refuses it.

**Cross-flow chains that must be included**, each with a running table of order pending quantity, stock, amount owed, tax and TDS after every step:
1. PO → 2 part receipts → 1 bill for both → 3 part payments.
2. Direct bill, no PO or receipt → one full payment.
3. 3 bills (direct, from PO, from receipt) → one payment covering all three: first full, second full, third partial.
4. One payment larger than the bills → rest becomes advance → next bill uses it partly, then fully.
5. Advance first → bill later → set advance against it → pay the rest.
6. Order → receipt → return before the bill → bill → payment.
7. Bill → part payment → debit note larger than what is left → credit → used on the next bill with a money part.
8. TDS supplier: advance with TDS → bill using it → payment of the balance → TDS report.
9. Customer: order → 2 deliveries → 1 invoice → receipt with customer TDS → credit note → GSTR-1 and ledger.
10. Cancel chain: try to cancel in the wrong order at every step (refused), then in the right order (allowed), and check stock and balances return to the start.
11. The same five routes on the selling side.
12. Month end: purchases, sales, returns and journals → closing stock → trial balance, profit and loss, balance sheet and GSTR-3B must agree with each other.

Also cover: duplicate actions (double click, submit twice, retry after failure), two users paying the same bill at once, accounting engine down and then back, data of one company never visible in another, rounding at paise level, limits exactly at, just below and just above (TDS thresholds, credit limit, 45 days, ageing buckets, financial-year end, books lock date).

## 13. Deliver it as an Excel file
Give the test cases as a downloadable Excel (.xlsx) file, not only as a table in the chat.
- **Sheets:** `Summary`, `Coverage`, one sheet per module in the order of Step 2, `Cross-flows`, `Test data`, `Open questions`.
- **Test case sheets:** the columns listed above, then `Actual result`, `Status` (drop-down: Not run, Pass, Fail, Blocked), `Tested by`, `Test date`, `Bug note`. Leave `Actual result`, `Tested by`, `Test date` and `Bug note` empty and set `Status` to Not run. You cannot run the software: never fill in an actual result.
- **IDs:** by module, such as BUY-001, SELL-001, GST-001, never reused.
- **Test data:** every made-up company, supplier, customer and item used, with GSTIN, PAN, state, HSN, rate and TDS section.
- **Open questions:** every CONFIRM with its test case ID.
- **Summary:** per module, the number of cases and how many are Pass, Fail, Blocked and Not run, counted by formulas.
- **Layout:** bold header row, frozen header, filters on, wrapped text, readable column widths, amounts as numbers with two decimals.
- **Step by step:** after each module give the updated file with all earlier sheets kept, then wait for me to say "next".
- If you cannot create a file, give each sheet as a CSV block with the same columns and say so.
