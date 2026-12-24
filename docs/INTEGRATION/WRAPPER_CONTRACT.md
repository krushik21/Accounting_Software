# Wrapper contract

What the Main Backend expects from the accounting service ("wrapper"). Any accounting software can
sit behind this: write a wrapper that keeps these promises, and the backend does not change.
Today's wrapper is `erpnext-wrapper`.

| Part of the contract | Where |
|---|---|
| Every endpoint, its request fields and examples | [`erpnext-wrapper/openapi.json`](../../erpnext-wrapper/openapi.json) |
| The rules a request list cannot show | this page |

## Keeping it true
- `erpnext-wrapper/test/openapi-snapshot.e2e-spec.ts` fails when the code and `openapi.json` differ.
  After a deliberate change: `UPDATE_OPENAPI=1 yarn vitest run test/openapi-snapshot`.
- `backend/test/support/contract.ts` checks each call the backend makes in its tests against
  `openapi.json`: unknown endpoint, unknown or missing field, wrong type.
- **Not checked automatically:** what the wrapper answers, and the rules below.

## 1. Every call
- Base path `/api/v1`. JSON in, JSON out.
- `Authorization: Bearer <service token>` (short-lived, signed by the backend), `X-Tenant-Id`
  (the company's id in the app), `X-Correlation-Id`, and when known `X-Acting-User-Id` and
  `Idempotency-Key`. Health checks need no token.
- Success: `{ "success": true, "data": ... }`.
- Failure: `{ "success": false, "error": { "code", "message", "retryable" } }`. `message` is shown to
  the user, so it must be plain words. `retryable: true` means "send the same thing again later".
- Codes: `VALIDATION_FAILED`, `NOT_FOUND`, `DUPLICATE`, `CONFLICT_STATE`, `TENANT_NOT_FOUND`,
  `TENANT_INACTIVE`, `UNAUTHORIZED_SERVICE`, `ENGINE_VALIDATION_ERROR` (the books refused it),
  `ENGINE_UNAVAILABLE`, `ENGINE_PERMISSION_DENIED`, `TIMEOUT`, `IDEMPOTENCY_KEY_REUSED`,
  `INTERNAL_ERROR`.

## 2. Rules for records
1. `PUT /<kind>/{ref}`: `ref` is the app's own id. The body is the whole record. **Sending it again
   must never create a second record**, even if the first reply was lost.
2. The reply's `erpName` is the books' id of the record. The app stores it and sends it back. Treat it
   as opaque text. A new wrapper over old data must accept the ids already stored (keep a mapping
   table in the wrapper's own database).
3. `status`: `DRAFT` (sales invoices and credit notes only: priced, not posted), `SUBMITTED` (posted),
   `CANCELLED` (its effect removed; safe to repeat).
4. `.../discard` deletes a draft and refuses a posted record.
5. **The books calculate GST.** A sales invoice or credit note answers
   `subtotal, cgstAmount, sgstAmount, igstAmount, totalAmount`; the app shows these.
   A purchase bill also answers `tdsAmount` and `totalAmount` when TDS applies.
6. Customers and suppliers answer the id of each address and contact: `{ ref, erpName }`.
7. Stock quantities stay in the app. Bills and invoices do not move stock in the books.

## 3. Accounts
`GET /accounts` returns `{ accounts: [...] }` in tree order, each with `name` (id), `label`, `parent`,
`isGroup`, `disabled`, `rootType` and `accountType`. The app relies on these values:

| Field | Values the app acts on |
|---|---|
| `rootType` | `Asset`, `Liability`, `Equity`, `Income`, `Expense` |
| `accountType` | `Receivable`, `Payable`, `Cash`, `Bank`, `Stock`, `Tax`, `Temporary` (the other side of opening balances) |

A `Tax` account with "GST" or "input/output tax" in its label is treated as a GST account.

## 4. Reports
All take `fromDate` and `toDate` (`YYYY-MM-DD`), except GSTR-3B which takes `month` (`YYYY-MM`).

**Table reports** (trial balance, profit and loss, balance sheet, general ledger and every
`/reports/accounting/{kind}`):

```json
{
  "columns": [{ "fieldname": "voucher_no", "label": "Voucher", "fieldtype": "Link" }],
  "result": [{ "voucher_no": "ACC-SINV-2026-00001", "indent": 0 }],
  "documentColumn": "voucher_no"
}
```
- Each row is an object keyed by `fieldname`; `indent` is the depth in a tree report.
- A total line is a row too, with "Total" (or "Opening", "Closing") as its first text.
- `fieldtype` drives the display: `Currency` money, `Float` / `Int` / `Percent` number,
  `Check` yes/no. `hidden: true` columns are not shown.
- `documentColumn` names the column holding record ids (`erpName`), so the app can show its own
  numbers beside them; `null` if the report has none.
- Bills brought over from old software are left out of the sales and purchase registers.

**TDS** (`/reports/accounting/tds`): `deducted`, one line per deducting document and section
(`ref` = `erpName`, `partyName`, `pan`, `section`, `supplierBillNo`, `taxableValue`, `tdsAmount`), and
`receivable`, the TDS customers kept back, one line per receipt (`ref`, `postingDate`, `tdsAmount`).

**GSTR-1** (`/reports/accounting/gstr-1`): `documents`, one per invoice or note in date order
(`ref` = `erpName`; amounts positive, also for returns; `section` as the GST portal names it), and
`hsnSummary`, one line per HSN code and unit.

**GSTR-3B**: `outwardSupplies`, `eligibleItc`, `blockedItc`, `inwardReverseCharge`.

## 5. ERPNext words still in the contract
These are ERPNext's own words. Another wrapper has to translate them.

| Where | Words |
|---|---|
| Company connection | `baseUrl`, `siteName`, `apiKey`, `apiSecret` |
| Parties | `gstCategory` (`Registered Regular` ...), type `Company` / `Individual` / `Partnership` |
| Masters | top groups such as `All Item Groups`; `GET /masters/lists/defaults` |
| Accounts | the `rootType` and `accountType` values above |
| Field names | `erpName`, `erpLedger`, `erpBankAccount` |
| Reports | report `{kind}` column names differ per software; the app shows whatever it is given |
