
| Date | Change |
|---|---|
| 2026-12-28 | A short sales invoice now prints on one page with the company's GSTIN at the top (note 15, CA question 69) |
| 2026-12-28 | TDS entered by journal voucher now shows in the TDS report; a receipt with only TDS (no money) is accepted (notes 04 and 05, CA question 68) |
| 2026-12-25 | Fixed: cancelling a document that accounting had refused left it "Syncing" for ever (note 08) |
| 2026-12-25 | Fixed: reverse-charge bills were refused by accounting (note 03); invoices with paise could not be paid because accounting rounded them (note 15); a deleted draft blocked the next invoice number. CA questions 66 and 67 |
| 2026-12-25 | Kasar and cash discount on receipts and payments, rate-difference notes, the accounting number as invoice number (job work in its own series) and invoice printing. New note 15, CA questions 61 to 65 |
| 2026-12-24 | Customer TDS can be entered when an advance pays the whole invoice (notes 05 and 14, CA question 60). A partly received or delivered order can be closed (note 08) |
| 2026-12-24 | GST payment / set-off entry (note 13, CA question 59); the books lock is now checked at submit (note 08); overseas suppliers are refused from the purchase order onwards (note 06) |
| 2026-12-24 | Known gaps listed in `docs/PENDING.md` (lock date, GST payment, TDS at the limit and others); CA question 58 |
| 2026-12-24 | Where books and backups must be kept: note 08, CA question 57; deployment plan in `docs/DEPLOYMENT.md` |
| 2026-12-24 | The TDS report now comes from the accounting books; customers' TDS is read from the TDS Receivable account. Notes 04 and 12, CA question 16 |
| 2026-12-24 | Fixed: a bill with TDS showed less still to pay than it should (TDS was taken off twice). Note 04 |
| 2026-12-24 | Advances paid and received, from the old software too; GST on service advances; TDS on supplier advances. New note 14, note 11, CA questions 53 to 56 |
| 2026-12-24 | A party's credit (from a debit / credit note or extra payment) can be used against the next invoice or bill. Lot numbers are now checked by the server too. Note 08, CA question 52 |
| 2026-12-24 | Income and expense so far can be brought over when switching mid-year; Closing stock entry. Notes 11 and 13, CA questions 50 and 51 |
| 2026-12-24 | Opening entries take GST balances brought from old software. Notes 11 and 13, CA question 31 |
| 2026-12-24 | What can and cannot be brought over from old software, corrected. Note 11 |
| 2026-12-24 | Owner decided: a company with records can never be deleted (already how the app works). Note 08, CA question 32 |
| 2026-12-24 | Report layout (GSTR-1 included) moved into the accounting service; figures unchanged. Note 10 |
| 2026-12-24 | Journal import from Excel/CSV; opening entries fill the Temporary Opening side themselves. Note 13 |
| 2026-12-24 | Journal Entries screens. Note 13, CA question 47 |
| 2026-12-24 | Journal entries: draft, post, cancel, reverse with history (no screen yet). Note 13, CA question 47 |
| 2026-12-24 | Accounts page: add accounts and groups, make a group, disable. Note 13 |
| 2026-12-24 | Journal plan: database, API and sync design filled in. Nothing built |
| 2026-12-24 | Journal plan: account groups added. Tried in ERPNext and rolled back |
| 2026-12-24 | Plan for journal entries written; note 13, CA questions 46 to 50. Nothing built |
| 2026-12-24 | Opening stock: quantities in the app, value only in the books. Closing stock entry not built. Note 11, CA questions 30 and 41 |
| 2026-12-24 | Unpaid bills and cash and bank balances can be brought over; left out of registers, no GST or TDS on them. Note 11, CA questions 43 to 45 |
| 2026-12-24 | A bill, note or payment sent again after a lost reply is no longer booked twice. Note 08 |
| 2026-12-24 | Customers, suppliers and items can be imported from a spreadsheet; how an empty GST type is read. Note 11, CA question 42 |
| 2026-12-23 | Noted that profit and the balance sheet do not count unsold stock. Note 12, CA question 41 |
| 2026-12-23 | GSTR-1 now comes from the accounting books (GST sales register and HSN report). B2C and interstate sales not yet compared on real entries. Notes 10, 12 |
| 2026-12-23 | GSTR-3B now comes from the accounting books, one month at a time. Blocked credit and reverse charge not yet compared on real entries. Notes 02, 12, CA question 40 |
| 2026-12-23 | Registers, dues, ageing and HSN summary now come from the accounting books; GSTR-1, GSTR-3B and TDS stay on our database. Note 12 |
| 2026-12-23 | Reports warn while documents have not reached the accounting books. CA question 39 (rounding of bill totals) |
| 2026-12-23 | Fixed: HSN summary (also inside GSTR-1) and TDS taken by customers showed every company's lines; HSN summary is now net of credit and debit notes. Note 12, CA question 38 |
| 2026-12-23 | Ten more reports shown from the accounting books (day book, cash flow, ledger balances, item-wise and GST registers); new note 12, CA questions 36 and 37 |
| 2026-12-23 | 0.25%, 3% and 40% can be chosen again; their ERPNext tax templates are created automatically; note 01, CA questions 7 and 35 |
| 2026-12-23 | Known gaps list brought up to date with the code (note 10) |
| 2026-12-23 | TDS sections and the TDS Payable account now load from ERPNext by themselves the first time TDS is used; TDS note |
| 2026-12-23 | Choices now match ERPNext: party types are Company, Individual, Partnership (no Proprietorship); GST rates 0.25%, 3% and 40% removed until ERPNext has templates; notes 01 and 08, CA questions 7, 34, 35 |
| 2026-12-23 | Testing-only button adds demo items with HSN 540752, 540761, 520852, 500720, 54023300 at 5% GST. The rate is from general knowledge, not a checked notification (CA question 33). Never available in production |
| 2026-12-22 | New note 11-opening-balances.md: what opening balances are, what the app does today (nothing; books start fresh) and the options for clients who move over from other software (not decided). CA questions 28 to 31 added. No tax rule changed |
| 2026-12-22 | Debit / credit notes can tick "goods went back / came back": the same step fixes the money and moves stock (counted with returns, so goods are never taken out twice). Return form says when only a note is needed. No tax rule changed |
| 2026-12-22 | Documents dated after today are refused by the server. Dates only; no tax rule changed |
| 2026-12-22 | A receipt / delivery note is refused for order goods a direct bill / invoice already moved in stock, and the reverse, so stock is never counted twice. Stock only; no tax rule changed |
| 2026-12-22 | Goods can go back (come back) on a debit (credit) note for a direct bill (invoice) too, from the warehouse it used. Stock only; no tax rule changed |
| 2026-12-22 | A purchase bill / sales invoice with goods but no receipt / delivery note now moves stock itself (warehouse required). Older ones are listed in Inventory to be recorded once. Stock only; no tax rule changed |
| 2026-12-22 | A return can no longer be made on goods that are already billed (invoiced); they go back with a debit (credit) note with the goods ticked. No tax rule changed |
| 2026-12-22 | The TDS Receivable ledger (where TDS deducted by customers is booked) is now created for every company; it was missing from ERPNext's standard chart. Every company now has its own ERPNext site (no tax rule changed) |
| 2026-12-18 | Folder created: GST, ITC, RCM, TDS, customer TDS and TCS, place of supply and exports, MSME rule, documents and books, glossary, code map. Written from public sources; not yet reviewed by a CA |
| 2026-12-18 | Cancel and correction rule for app-only documents (orders, receipts, deliveries, returns) and the books lock added to 08 |
| 2026-12-18 | Cancel rule for invoices, debit/credit notes and payments, same-day invoice cancel, TDS-deposited payment block (assumed 7th-of-next-month) added to 08 |
| 2026-12-18 | Added CA_QUESTIONS.md: single list of open questions for the CA |
| 2026-12-18 | Purchases and Sales screens added to the app; the bill form shows reverse charge and TDS in plain words and the receipt form takes the TDS a customer deducted. No rule changed |
| 2026-12-18 | Inventory screen (stock now and movements) added; no accounting rule changed |
| 2026-12-18 | Reports screen added. GSTR-3B now counts credit only on lines marked claimable, shows blocked credit apart, reads reverse charge from the bill and shows it as cash payable; questions 14-15 added for the CA |
| 2026-12-18 | General ledger can be limited to one customer or supplier (no rule changed) |
| 2026-12-21 | Ageing report and TDS report added to Reports. The TDS deposit date for March is now 30 April, as the notes always said (the code used the 7th); CA_QUESTIONS row 16 |
| 2026-12-22 | Billing counts on the receipt/delivery and on its order together (no double billing); a billed order cannot be cancelled; bill form combines ticked orders and receipts and warns on a changed rate. No tax rule changed |
| 2026-12-22 | Sales invoice limit is delivered minus returned; purchase bill defaults to the kept quantity with a note above it; return form warns when the document is already billed. CA question 25 added |
| 2026-12-22 | Credit with a supplier or customer (debit / credit note or payment bigger than what was owed) is shown in the outstanding report and warned about before a note is submitted. No tax rule changed |
| 2026-12-22 | Customer credit limit now counts other draft invoices, is checked again on submit and locked per customer. No tax rule changed |
| 2026-12-22 | Payments and notes wait for their invoice to finish sending; a second draft return over what is left is refused at save. No tax rule changed |
| 2026-12-22 | Documents cannot be dated before the document they follow (order, receipt/delivery, invoice). No tax rule changed |
| 2026-12-21 | Bank, cheque and UPI payments and receipts now need a reference number and date (ERPNext refuses them otherwise); added to 08. No tax rule changed |
| 2026-12-21 | A payment or receipt that accounting refused can be corrected (mode, bank, reference) and sent again; the reason shows on the list row. No tax rule changed |
| 2026-12-22 | Second tax audit (BRD/TAX_FLOW_AUDIT.md §8). Supplier lower-deduction certificate (s.197); customer TCS and "customer deducts TDS" settings; notes on bills and invoices. 04 and 05 updated; CA_QUESTIONS rows 17-24 |
| 2026-12-22 | Company setup flow: a company is saved first and connected to its ERPNext site afterwards; an admin can delete a company only while nothing is saved in it (books must be kept; retention periods are from secondary sources, CA_QUESTIONS row 32). Opening balances options added earlier (rows 28-31). No tax rule changed |
