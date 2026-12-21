# Changelog of the accounting notes

| Date | Change |
|---|---|
| 2026-12-18 | Folder created: GST, ITC, RCM, TDS, customer TDS and TCS, place of supply and exports, MSME rule, documents and books, glossary, code map. Written from public sources; not yet reviewed by a CA |
| 2026-12-18 | Cancel and correction rule for app-only documents (orders, receipts, deliveries, returns) and the books lock added to 08 |
| 2026-12-18 | Cancel rule for invoices, debit/credit notes and payments, same-day invoice cancel, TDS-deposited payment block (assumed 7th-of-next-month) added to 08 |
| 2026-12-18 | Added CA_QUESTIONS.md: single list of open questions for the CA |
| 2026-12-18 | Purchases and Sales screens added to the app; the bill form shows reverse charge and TDS in plain words and the receipt form takes the TDS a customer deducted. No rule changed |
| 2026-12-18 | Inventory screen (stock now and movements) added; no accounting rule changed |
| 2026-12-18 | Reports screen added. GSTR-3B now counts credit only on lines marked claimable, shows blocked credit apart, reads reverse charge from the bill and shows it as cash payable; questions 14-15 added for the CA |
| 2026-12-18 | General ledger can be limited to one customer or supplier (no rule changed) |
| 2026-12-21 | Ageing report and TDS report added to Reports. The TDS deposit date for March is now 30 April, as the notes always said (the code used the 7th); CA_QUESTIONS row 16 |
| 2026-12-21 | Bank, cheque and UPI payments and receipts now need a reference number and date (ERPNext refuses them otherwise); added to 08. No tax rule changed |
| 2026-12-21 | A payment or receipt that accounting refused can be corrected (mode, bank, reference) and sent again; the reason shows on the list row. No tax rule changed |
