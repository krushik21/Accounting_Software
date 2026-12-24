# How the app applies these rules (where to look)

| Rule | Where it lives |
|---|---|
| GST mode on purchases (none / CGST+SGST / IGST, RCM) | `backend/src/common/tax/tax-rules.ts` → `decidePurchaseGst` |
| GST mode on sales (place of supply, SEZ, export, LUT) | same file → `decideSalesGst` |
| TDS default, no-PAN and switched-off warnings | same file → `decideTds` |
| MSME 45-day warning | same file → `msmePaymentWarning` |
| Customer TDS cap (20%) | same file → `customerTdsProblem` |
| Lower-deduction certificate checks and bill notes | same file → `checkLowerDeductionCert`, `lowerDeductionWarnings` |
| Customer TCS / customer-deducts-TDS settings and invoice notes | same file → `checkTcsConfig`, `checkCustomerTdsConfig`, `salesPartyTaxWarnings` |
| GST rate slabs and date rules per HSN | `backend/src/items/item-rules.ts`, `frontend/src/lib/validators/india.ts` |
| PAN / GSTIN / bank / IFSC checks | `backend/src/companies/gstin.ts`, `backend/src/common/party/party-rules.ts`, frontend `lib/validators/india.ts` |
| Purchase invoice, debit note, supplier payment | `backend/src/purchase/purchase-accounting.service.ts` |
| Sales invoice, credit note, customer receipt | `backend/src/sales/sales-accounting.service.ts` |
| PO, receipt, delivery note, returns, stock | `backend/src/purchase/purchase-docs.service.ts`, `backend/src/sales/sales-docs.service.ts` |
| Sending documents to ERPNext | `erpnext-wrapper/src/purchase`, `erpnext-wrapper/src/sales`; place-of-supply labels in `erpnext-wrapper/src/companies/india-states.ts` |
| Longer audit with every decision and its legal basis | `docs/BRD/TAX_FLOW_AUDIT.md` |
| Business decisions (what goes where) | `docs/ARCHITECTURE/ARCHITECTURE_DECISIONS.md` (ADR-017 etc.) |
| Ageing and TDS reports | `backend/src/reports/reports.service.ts` → `ageing`, `tdsReport` (TDS figures from the accounting service's `/reports/accounting/tds`); ages and the deposit date in `backend/src/common/cancel-rules.ts` (`ageBucket`, `tdsDepositDueDate`) |
| GSTR-1, GSTR-3B and HSN reports | `backend/src/reports/reports.service.ts` → `gstr1` and `gstr3b` (both from the books; the books' layout is turned into ours in `erpnext-wrapper/src/reports/format.ts`), `hsnSummary`; screen `frontend/src/features/reports` |

## Known gaps (not built)
Checked against the code on 2026-12-23.

- E-invoice and e-way bill.
- Lower-deduction certificate rate is not applied automatically (the certificate is stored and shown as a warning).
- TCS is not calculated or booked (the app warns you).
- No MSME-only ageing report (the general ageing report exists, and a 45-day warning).
- TDS deposits are not tracked: the TDS report shows what is due, not what was paid.
- Imports from overseas suppliers (such bills are refused).
- Not verified: that TDS is worked out on the value without GST (ERPNext calculates it).
- A submitted document cannot be amended: cancel it and make a new one (ADR-010).

Built since this list was first written: bill quantity matching against order / receipt, and cancelling submitted documents.
