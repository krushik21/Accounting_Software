# Accounting Reports & GST – Module BRD

**Module codes:** RPT, GST
**Module status:** APPROVED (2026-12-16)
**Last updated:** 2026-12-16

## Scope
Read-only reporting across PostgreSQL (local stock, registers, GSTR-1/3B/HSN) and ERPNext (Trial Balance, Profit & Loss, Balance Sheet, General Ledger).

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-RPT-001 | Purchase & Sales Registers | Date-filtered Purchase Register (PI + DN) and Sales Register (SI + CN) | APPROVED |
| REQ-RPT-002 | Party Outstanding & Stock Summary | Open payables/receivables per party and local stock balance per item/warehouse/lot | APPROVED |
| REQ-RPT-003 | Financial Statements (ERPNext) | Trial Balance, Profit & Loss, Balance Sheet, and General Ledger from ERPNext | APPROVED |
| REQ-GST-001 | GSTR-1 & HSN Summary | Outward supplies (B2B, B2C, CDNR) and HSN-wise GST summary from posted invoices/notes | APPROVED |
| REQ-GST-002 | GSTR-3B Summary | Output GST, Input ITC, Reverse Charge inward supplies, and Net GST Payable | APPROVED |
