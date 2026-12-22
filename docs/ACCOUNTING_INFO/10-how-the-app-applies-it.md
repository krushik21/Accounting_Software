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
| Ageing and TDS reports | `backend/src/reports/reports.service.ts` → `ageing`, `tdsReport`; ages and the deposit date in `backend/src/common/cancel-rules.ts` (`ageBucket`, `tdsDepositDueDate`) |
| GSTR-1, GSTR-3B and HSN reports | `backend/src/reports/reports.service.ts` → `gstr1`, `gstr3b`, `hsnSummary`; screen `frontend/src/features/reports` |

## Known gaps (not built)
E-invoice and e-way bill; lower-deduction certificate rate applied automatically (the certificate is stored and shown as a note); TCS calculation and booking; MSME-only ageing report (the general ageing report exists); TDS deposit tracking (the TDS report shows what is due, not what was paid); imports from overseas suppliers; TDS base excluding GST check; invoice quantity matching against PO / receipt; cancel and amend of submitted documents (ADR-010).
