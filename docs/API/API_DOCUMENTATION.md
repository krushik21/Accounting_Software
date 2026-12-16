# API Documentation

**Version:** 0.1 · **Status:** DRAFT. These are proposed contract *shapes*, not final endpoints. Each endpoint becomes final only when the module requirement that needs it is APPROVED (owner rule: "do not blindly implement all endpoints").

**Live API docs / testing (owner decision 2026-12-14):** Swagger UI at `http://localhost:3001/api/docs` (Main Backend) and `http://localhost:3002/api/v1/docs` (Wrapper, internal), enabled with `SWAGGER_ENABLED=true`. The OpenAPI JSON is at `…/docs-json`.

Two APIs exist (ADR-001):
1. **Main Backend API** – used by Next.js. Defined per module later.
2. **ERPNext Wrapper API** – used only by the Main Backend. Internal, versioned, documented below.

## 0. Swagger response documentation (standing rule, REQ-API-003, owner 2026-12-15)

Applies to every endpoint of every module, in the Main Backend and the Wrapper.

- **Success:** `@ApiSuccess(status, description, exampleData)` documents the 200/201/202 response. Swagger shows `{ success: true, data, meta }` with the example.
- **Errors:** `@ApiError(status, description, code)` for each error the endpoint can really return (no copy-paste of every status). All errors use one schema, `ErrorEnvelopeDoc`: `{ success: false, error: { code, message, details[], retryable }, meta: { correlationId } }`.
- **Shortcuts:** backend `ApiValidationError()`, `ApiNotFound(what)`; Wrapper `ApiServiceAuth()` (401), `ApiTenantErrors()` (400/403/404), `ApiEngineErrors(writes)` (409/422 on writes, 502/503/504). A protected controller puts its 401 at class level.
- **Helpers:** `src/common/api-responses.ts` in each app; backend examples in `backend/src/common/api-examples.ts`.
- **Check:** `test/api-docs.e2e-spec.ts` in each app builds the OpenAPI document and fails CI when an operation has no summary, no 2xx response with a description and example, an error that does not use the shared schema, or a protected operation without 401.

## 1. Wrapper API conventions (DRAFT)

**Base path:** `/api/v1` (versioned in the URL; breaking changes → `/api/v2`).

**Required headers**

| Header | Purpose |
|---|---|
| `Authorization: Bearer <service token>` | Ed25519-signed JWT, max 5 minutes (ADR-012) |
| `X-Tenant-Id` | Which business; Wrapper resolves site + company |
| `X-Correlation-Id` | Traces one user action across all three apps |
| `X-Acting-User-Id` | For audit only; Wrapper does not authorise users |
| `Idempotency-Key` | Required on create, submit, cancel, amend, bulk |

**Success envelope**
```json
{ "success": true, "data": { }, "meta": { "correlationId": "…", "page": 1, "pageSize": 50, "total": 120 } }
```

**Error envelope**
```json
{ "success": false, "error": { "code": "VALIDATION_FAILED", "message": "Readable message", "details": [ { "field": "items[0].rate", "issue": "must be > 0" } ], "retryable": false }, "meta": { "correlationId": "…" } }
```
Proposed error codes: VALIDATION_FAILED, NOT_FOUND, DUPLICATE, CONFLICT_STATE (e.g. cancel an already cancelled doc), TENANT_NOT_FOUND, TENANT_INACTIVE, UNAUTHORIZED_SERVICE, ENGINE_VALIDATION_ERROR (ERPNext rejected it), ENGINE_UNAVAILABLE, ENGINE_PERMISSION_DENIED (ERPNext refused the integration user; not retried), TIMEOUT, IDEMPOTENCY_KEY_REUSED (same key, different body), INTERNAL_ERROR. ERPNext stack traces and internals are never returned.

**List queries:** `?page=&pageSize=&sort=&filter[field]=value&fromDate=&toDate=`.

**References:** Wrapper returns `externalRef` (opaque string). The Main Backend never parses it.

## 2. Operations per resource (DRAFT analysis)

Legend: C create · R read one · L list · U update (draft only) · S submit · X cancel · A amend · UP upsert by our id · B bulk · CALC calculate without saving

| Resource | Proposed operations | Notes |
|---|---|---|
| health | GET `/health` (liveness), GET `/health/ready` (ERPNext reachable per tenant) | |
| companies | C, R, L | create only if ADR-015 says Wrapper provisions companies |
| customers | UP (`PUT /customers/{ourId}`), R, L, B | upsert keeps master sync idempotent; delete PENDING (ERPNext blocks delete once used; disable instead?) |
| suppliers | same as customers | |
| items | same as customers | |
| sales-orders | C, R, L, U, S, X, A | only if Q-009 says orders are used |
| sales-invoices | C (draft or submit-on-create), R, L, U, S, X, A, CALC | CALC per ADR-003 |
| delivery-notes | C, R, L, S, X, A | depends on ADR-002 |
| purchase-orders | C, R, L, U, S, X, A | depends on Q-009 |
| purchase-invoices | C, R, L, U, S, X, A, CALC | |
| purchase-receipts | C, R, L, S, X, A | depends on ADR-002 |
| payment-entries | C, R, L, S, X | amend rare; PENDING |
| journal-entries | C, R, L, S, X, A | |
| ledgers | L (by account / party / date range) | read only |
| reports | GET `/reports/{reportCode}?filters` | report catalogue per REPORTS module |

Action endpoints style (PROPOSED): `POST /sales-invoices/{ref}/submit`, `/cancel`, `/amend`.

## 3. Main Backend API
Defined module by module after requirements approval. It will never expose Wrapper or ERPNext details to Next.js. Live reference: Swagger UI at `/api/docs` (when `SWAGGER_ENABLED=true`).

### 3.1 AUTH (REQ-AUTH-001..005)
All endpoints need `Authorization: Bearer <accessToken>` except those marked public. Responses use the standard envelope `{ success, data | error, meta: { correlationId } }`.

| Method | Path | Body | Result | Errors |
|---|---|---|---|---|
| POST | `/api/auth/login` (public) | `{ email, password }` | `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn: 900, user }` | 400 VALIDATION_FAILED, 401 UNAUTHENTICATED (same message for unknown email, wrong password, disabled) |
| POST | `/api/auth/refresh` (public) | `{ refreshToken }` | same as login; refresh token rotated | 401 UNAUTHENTICATED |
| POST | `/api/auth/logout` | none | `{ loggedOut: true }`; session ends at once | 401 |
| GET | `/api/auth/me` | | user | 401 |
| GET | `/api/admin-users` | | list of users | 401 |
| POST | `/api/admin-users` | `{ email, fullName, password (≥8) }` | user (201) | 400, 409 DUPLICATE |
| PATCH | `/api/admin-users/{id}` | `{ isActive }` | user | 400, 404 NOT_FOUND, 409 CONFLICT_STATE (disable yourself / last admin) |

`user` = `{ id, email, fullName, role, isActive, createdAt }`. Password hashes and tokens are never returned except the tokens issued by login/refresh.

### 3.2 COMPANY (REQ-COM-001..007)
All need an admin login.

| Method | Path | Body | Result | Errors |
|---|---|---|---|---|
| POST | `/api/companies` | `{ name, abbreviation, legalName, gstin, stateCode, addressLine1, addressLine2?, city, pincode, phone?, email?, booksStartDate (YYYY-MM-DD) }` | company (201), `syncStatus` PENDING; accounting is set up in the background | 400 VALIDATION_FAILED (incl. GSTIN reasons in `details`), 409 CONFLICT_STATE (a company already exists) |
| GET | `/api/companies/current` | | company | 404 NOT_FOUND |
| PATCH | `/api/companies/current` | `{ addressLine1, addressLine2?, city, pincode, phone?, email? }` (other fields refused; send all contact fields) | company, saved at once, `syncStatus` PENDING | 400, 404 |
| POST | `/api/companies/current/retry-sync` | | company | 404, 409 (nothing failed) |

`company` = all columns of `companies` except `created_by_id`, plus `accountingReady` (true once the company exists in accounting); `booksStartDate` as YYYY-MM-DD.

### 3.3 Sync queue (ADR-007, REQ-ARC-014)
| Method | Path | Result | Errors |
|---|---|---|---|
| GET | `/api/sync-jobs?status=&entityType=` | newest 100 jobs (without payload) | 400 bad status |
| POST | `/api/sync-jobs/{id}/retry` | job, now PENDING with fresh attempts | 404, 409 (not FAILED/RETRY_REQUIRED) |

### 3.4 MASTERS (REQ-MST-001, 002, 004; built 2026-12-14)
All need an admin login and a company that is ready in accounting (409 CONFLICT_STATE otherwise). Writes are saved at once and sent to accounting in the background (ADR-007); each record shows `syncStatus` / `syncError`.

| Method | Path | Body | Result | Errors |
|---|---|---|---|---|
| GET | `/api/masters/readiness` | | `{ ready, items: [{ key, label, ok, detail? }] }`: company ready, all masters synced, then accounting's own checks (bank account, payment modes, payment terms, sales defaults, GST accounts, default ledgers, perpetual inventory off) | 404 no company |
| GET | `/api/masters/bank-accounts` | | bank accounts, default first | |
| POST | `/api/masters/bank-accounts` | `{ bankName, accountName, accountNumber (6–20 digits), ifsc, branch?, isDefault? }` | bank account (201). The first one is always the default | 400, 409 DUPLICATE (same number or name), 409 company not ready |
| GET | `/api/masters/bank-accounts/{id}` | | bank account incl. `erpLedger`, `erpBankAccount` | 404 |
| PATCH | `/api/masters/bank-accounts/{id}` | `{ bankName?, accountName?, accountNumber?, ifsc?, branch?, isDefault?, isActive? }`; bank, account name and number only while no payment or entry uses the account (owner rule 2026-12-15) | bank account | 400, 404, 409 (used account: name fields/number locked; default cannot be disabled or un-defaulted; disabled cannot be default; account used in settings; DUPLICATE number or name) |
| POST | `/api/masters/bank-accounts/{id}/retry-sync` | | bank account | 404, 409 nothing to retry |
| GET | `/api/masters/payment-terms` | | templates, default first | |
| POST | `/api/masters/payment-terms` | `{ name, creditDays (0–365), isDefault? }` | template (201) | 400, 409 DUPLICATE |
| GET / PATCH | `/api/masters/payment-terms/{id}` | PATCH `{ creditDays?, isDefault?, isActive? }`; name cannot change | template incl. `erpName` | 400, 404, 409 |
| POST | `/api/masters/payment-terms/{id}/retry-sync` | | template | 404, 409 |

### 3.5 MASTERS part 2 (REQ-MST-003, 005; built 2026-12-15)
| Method | Path | Body | Result | Errors |
|---|---|---|---|---|
| GET | `/api/masters/settings` | | `{ bankTransferAccountId, chequeAccountId, upiAccountId, defaultCustomerGroupId, defaultTerritoryId, syncStatus (NOT_SET until first saved), syncError, updatedAt }` | 404 no company |
| PUT | `/api/masters/settings` | any of `{ bankTransferAccountId, chequeAccountId, upiAccountId, defaultCustomerGroupId, defaultTerritoryId, poRequiredForPurchaseInvoice, soRequiredForSalesInvoice, supplierBillNoUnique, gstRoundOffPerComponent, termsAndConditions, msmeUdyamNo, lutNo, printBankAccountId }`; omitted fields keep their value | settings, PENDING | 400 (unknown, disabled or wrong-type entry, invalid Udyam/text), 409 (bank account or entry not in accounting yet; company not ready) |
| POST | `/api/masters/settings/print-images/{kind}` | `multipart/form-data` (`file`: PNG/JPG ≤ 2 MB), `kind` = `logo` or `signature` | settings with `logoFile`/`signatureFile`, PENDING | 400, 409, 502, 504 |
| POST | `/api/masters/settings/retry-sync` | | settings | 404, 409 |
| POST | `/api/masters/lists/import-defaults` | | `{ imported: { CUSTOMER_GROUP: n, ... } }`: accounting's existing leaf groups, territories and enabled units, stored as ERPNEXT_DEFAULT and already synced; safe to repeat | 409 company not ready |
| GET | `/api/masters/lists/{type}` | | entries; type = CUSTOMER_GROUP, SUPPLIER_GROUP, ITEM_GROUP, TERRITORY, UOM, WAREHOUSE | 400 bad type |
| POST | `/api/masters/lists/{type}` | `{ name, wholeNumberOnly? (units only) }` | entry (201) under the list's root ("All Customer Groups" ...). WAREHOUSE is kept only in our app (ADR-017) and is SUCCESS at once | 400, 409 DUPLICATE |
| PATCH | `/api/masters/lists/{type}/{id}` | `{ wholeNumberOnly?, isActive? }`; name cannot change | entry | 400, 404, 409 (sales default cannot be disabled) |
| POST | `/api/masters/lists/{type}/{id}/retry-sync` | | entry | 404, 409 |

## 4. Wrapper API: companies (built)
Service token (ADR-012) and `X-Tenant-Id` (= backend company id) required.

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/api/v1/companies` | `{ companyName, abbreviation, legalName, gstin, pan, stateCode, addressLine1, addressLine2?, city, pincode, phone?, email?, booksStartDate }` | `{ companyRef, financialYear, status: "READY" }`. Idempotent: each ERPNext step checks before creating |
| GET | `/api/v1/companies/current` | | `{ companyRef, status }`; 404 TENANT_NOT_FOUND |
| PUT | `/api/v1/companies/current/contact` | `{ addressLine1, addressLine2?, city, pincode, phone?, email? }` | `{ companyRef, updated: true }` |

ERPNext steps (Wrapper only): Company (`default_currency` INR, `country` India, `create_chart_of_accounts_based_on` Standard Template, `chart_of_accounts` Standard), Fiscal Year (April–March covering the start date), Address linked to the company (`is_your_company_address`, GSTIN, state name from the GST state code), then the `tenants` row.

## 5. Wrapper API: masters (built 2026-12-14)
Service token and `X-Tenant-Id` required. `{ref}` = the backend record id. Each PUT receives the full state and makes ERPNext match it (check before create; no write when already in step), so retries are safe.

| Method | Path | Body | Result | ERPNext steps |
|---|---|---|---|---|
| GET | `/api/v1/masters/readiness` | | `{ items }` | reads Company, Mode of Payment (Cash, Bank Transfer, Cheque, UPI), Selling Settings, GST Settings |
| PUT | `/api/v1/masters/bank-accounts/{ref}` | `{ bankName, accountName, accountNumber, ifsc, branch?, isDefault, isActive, erpLedger?, erpBankAccount? }` (names from the last sync; if they differ from the new names the ledger is renamed with ERPNext's update_account_number and the Bank Account with rename_doc) | `{ erpLedger, erpBankAccount }` | Bank; Account `<accountName> - <ABBR>` under "Bank Accounts - ABBR" (type Bank, INR; disabled when inactive); Bank Account `<accountName> - <bankName>` (is_company_account, bank_account_no, branch_code = IFSC, is_default, disabled; other defaults cleared); Company.default_bank_account when default |
| PUT | `/api/v1/masters/payment-terms/{ref}` | `{ name, creditDays, isDefault, isActive }` | `{ erpName }` | Payment Term (100%, "Day(s) after invoice date", credit_days); Payment Terms Template with that one row; Company.payment_terms set when default, cleared when no longer default || GET | `/api/v1/masters/lists/defaults` | | `{ CUSTOMER_GROUP: [{name}], SUPPLIER_GROUP, ITEM_GROUP, TERRITORY, UOM: [{name, wholeNumberOnly}] }` | leaf (is_group 0) Customer/Supplier/Item Groups and Territories; enabled UOMs |
| PUT | `/api/v1/masters/lists/{type}/{ref}` | `{ listType, name, parentName?, wholeNumberOnly, isActive }` | `{ erpName }` | Customer/Supplier/Item Group or Territory (is_group 0, under parent or root; created once, ERPNext has no disabled flag for these), UOM (must_be_whole_number, enabled). Other types 400 |
| PUT | `/api/v1/masters/settings` | `{ paymentModes?, salesDefaults?, businessRules?, termsAndConditions?, printDetails? }` | `{ applied: true }` | Mode of Payment, Selling Settings, Buying Settings, Accounts Settings, GST Settings, Terms and Conditions, Company (`enable_perpetual_inventory`, `company_logo`, `show_physical_signature`, `registration_details_for_printing`, `bank_details_for_printing`) |
| POST | `/api/v1/masters/print-files` | `{ fileName, mimeType, contentBase64 }` | `{ fileUrl }` | Frappe `/api/method/upload_file` attached to `Company` |

## 6. Backend API: suppliers & TDS sections (built 2026-12-16)
Bearer JWT required on every route.

| Method | Path | Body / Query | Result | Errors |
|---|---|---|---|---|
| POST | `/api/tds-sections/import` | | `{ total, imported }`: imports ERPNext Tax Withholding Categories; safe to repeat | 404, 409, 502 |
| GET | `/api/tds-sections` | | `{ tdsPayableLedger, sections }` with current ERPNext rate rows | 404, 409 |
| PUT | `/api/tds-sections/ledger` | `{ tdsPayableLedger }` | `{ tdsPayableLedger }` | 400, 404, 409 |
| GET | `/api/suppliers` | `?search=&supplierGroupId=&gstCategory=&tdsCategoryId=&msmeType=&active=&syncStatus=&page=&pageSize=` | `{ suppliers, total, page, pageSize }` | 400 |
| GET | `/api/suppliers/:id` | | supplier with addresses, contacts, bankAccounts | 400, 404 |
| POST | `/api/suppliers` | `{ name, supplierType, supplierGroupId, gstCategory, gstin?, pan?, paymentTermsId?, tdsCategoryId?, reverseCharge?, msmeType?, udyamNo?, notes?, addresses[], contacts? }` | supplier (`code: SUPP-XXXX`, PENDING) | 400, 404, 409 |
| PATCH | `/api/suppliers/:id` | partial supplier fields (`supplierType`/`gstCategory`/`gstin`/`pan` locked once `isUsed`) | supplier (PENDING) | 400, 404, 409 |
| POST | `/api/suppliers/:id/disable` | | supplier (`isActive: false`, PENDING) | 400, 404 |
| POST | `/api/suppliers/:id/enable` | | supplier (`isActive: true`, PENDING) | 400, 404 |
| POST | `/api/suppliers/:id/retry-sync` | | supplier (PENDING) | 400, 404, 409 |
| POST | `/api/suppliers/:id/addresses` | `AddressInput` | supplier (PENDING) | 400, 404, 409 |
| PATCH | `/api/suppliers/:id/addresses/:addressId` | `UpdateSupplierAddressDto` | supplier (PENDING) | 400, 404, 409 |
| POST | `/api/suppliers/:id/contacts` | `ContactInput` | supplier (PENDING) | 400, 404, 409 |
| PATCH | `/api/suppliers/:id/contacts/:contactId` | `UpdateSupplierContactDto` | supplier (PENDING) | 400, 404, 409 |
| GET | `/api/suppliers/:id/bank-accounts` | | bank accounts | 400, 404 |
| POST | `/api/suppliers/:id/bank-accounts` | `{ bankName, accountHolderName, accountNumber, ifsc, branch?, isDefault? }` | bank account (PENDING) | 400, 404, 409 |
| PATCH | `/api/suppliers/:id/bank-accounts/:bankAccountId` | partial bank account fields | bank account (PENDING) | 400, 404, 409 |
| POST | `/api/suppliers/:id/bank-accounts/:bankAccountId/retry-sync` | | bank account (PENDING) | 400, 404, 409 |

## 7. Wrapper API: suppliers & TDS sections (built 2026-12-16)
Service token and `X-Tenant-Id` required.

| Method | Path | Body | Result |
|---|---|---|---|
| GET | `/api/v1/tds-sections` | | `{ sections }` from ERPNext `Tax Withholding Category` |
| PUT | `/api/v1/tds-sections/{name}/account` | `{ account }` | `{ name, account }` (adds/updates company row in `Tax Withholding Category.accounts`) |
| PUT | `/api/v1/suppliers/{ref}` | full supplier + addresses + contacts | `{ erpName, addresses: [{ ref, erpName }], contacts: [{ ref, erpName }] }` |
| PUT | `/api/v1/suppliers/{ref}/bank-accounts/{bankRef}` | `{ supplierErpName, erpBankAccount?, bankName, accountHolderName, accountNumber, ifsc, branch?, isDefault, isActive }` | `{ erpBankAccount }` |

## 8. Backend API: customers (built 2026-12-16)
Bearer JWT required on every route.

| Method | Path | Body / Query | Result | Errors |
|---|---|---|---|---|
| GET | `/api/customers` | `?search=&customerGroupId=&territoryId=&gstCategory=&active=&syncStatus=&page=&pageSize=` | `{ customers, total, page, pageSize }` | 400 |
| GET | `/api/customers/:id` | | customer with addresses, contacts, bankAccounts | 400, 404 |
| POST | `/api/customers` | `{ name, customerType, customerGroupId?, territoryId?, gstCategory, gstin?, pan?, paymentTermsId?, creditLimit?, notes?, addresses[], contacts? }` | customer (`code: CUST-XXXX`, PENDING) | 400, 404, 409 |
| PATCH | `/api/customers/:id` | partial customer fields (`customerType`/`gstCategory`/`gstin`/`pan` locked once `isUsed`) | customer (PENDING) | 400, 404, 409 |
| POST | `/api/customers/:id/disable` | | customer (`isActive: false`, PENDING) | 400, 404 |
| POST | `/api/customers/:id/enable` | | customer (`isActive: true`, PENDING) | 400, 404 |
| POST | `/api/customers/:id/retry-sync` | | customer (PENDING) | 400, 404, 409 |
| POST | `/api/customers/:id/addresses` | `AddressInput` | customer (PENDING) | 400, 404, 409 |
| PATCH | `/api/customers/:id/addresses/:addressId` | `UpdateCustomerAddressDto` | customer (PENDING) | 400, 404, 409 |
| POST | `/api/customers/:id/contacts` | `ContactInput` | customer (PENDING) | 400, 404, 409 |
| PATCH | `/api/customers/:id/contacts/:contactId` | `UpdateCustomerContactDto` | customer (PENDING) | 400, 404, 409 |
| GET | `/api/customers/:id/bank-accounts` | | bank accounts | 400, 404 |
| POST | `/api/customers/:id/bank-accounts` | `{ bankName, accountHolderName, accountNumber, ifsc, branch?, isDefault? }` | bank account (PENDING) | 400, 404, 409 |
| PATCH | `/api/customers/:id/bank-accounts/:bankAccountId` | partial bank account fields | bank account (PENDING) | 400, 404, 409 |
| POST | `/api/customers/:id/bank-accounts/:bankAccountId/retry-sync` | | bank account (PENDING) | 400, 404, 409 |

## 9. Wrapper API: customers (built 2026-12-16)
Service token and `X-Tenant-Id` required.

| Method | Path | Body | Result |
|---|---|---|---|
| PUT | `/api/v1/customers/{ref}` | full customer + creditLimit + addresses + contacts | `{ erpName, addresses: [{ ref, erpName }], contacts: [{ ref, erpName }] }` |
| PUT | `/api/v1/customers/{ref}/bank-accounts/{bankRef}` | `{ customerErpName, erpBankAccount?, bankName, accountHolderName, accountNumber, ifsc, branch?, isDefault, isActive }` | `{ erpBankAccount }` |

## 10. Backend API: purchase & stock (built 2026-12-16)
Bearer JWT required on every route.

| Method | Path | Body / Query | Result | Errors |
|---|---|---|---|---|
| GET / POST | `/api/purchase-orders` | `{ supplierId, orderDate, expectedDate?, paymentTermsId?, notes?, items[] }` | PO (`PO-XXXX`, app-only) | 400, 404, 409 |
| GET | `/api/purchase-orders/:id` | | PO | 400, 404 |
| POST | `/api/purchase-orders/:id/submit` / `cancel` | | PO (`SUBMITTED` / `CANCELLED`) | 400, 404, 409 |
| GET / POST | `/api/purchase-receipts` | `{ supplierId, purchaseOrderId?, warehouseId, receiptDate, supplierChallanNo?, items[] }` | PR (`PR-XXXX`, app-only) | 400, 404, 409 |
| GET | `/api/purchase-receipts/:id` | | PR | 400, 404 |
| POST | `/api/purchase-receipts/:id/submit` | | PR (`SUBMITTED`, adds local stock) | 400, 404, 409 |
| GET / POST | `/api/purchase-returns` | `{ purchaseReceiptId, returnDate, reason?, items[] }` | Purchase Return (`PRET-XXXX`, app-only) | 400, 404, 409 |
| GET | `/api/purchase-returns/:id` | | Purchase Return | 400, 404 |
| POST | `/api/purchase-returns/:id/submit` | | Purchase Return (`SUBMITTED`, reduces local stock) | 400, 404, 409 |
| GET | `/api/stock/balance` | `?itemId=&warehouseId=` | `[{ itemId, warehouseId, uomId, lotNumber, qty }]` | 400 |
| GET / POST | `/api/purchase-invoices` | `{ supplierId, purchaseOrderId?, purchaseReceiptId?, billNo, billDate, postingDate, paymentTermsId?, applyTds?, tdsCategoryId?, items[] }` | PI (`PINV-XXXX`, computes GST) | 400, 404, 409 |
| GET | `/api/purchase-invoices/:id` | | PI | 400, 404 |
| POST | `/api/purchase-invoices/:id/submit` / `retry-sync` | | PI (`SUBMITTED`, PENDING -> ERPNext) | 400, 404, 409 |
| GET / POST | `/api/debit-notes` | `{ purchaseInvoiceId, postingDate, reason?, items[] }` | Debit Note (`DN-XXXX`) | 400, 404, 409 |
| GET | `/api/debit-notes/:id` | | Debit Note | 400, 404 |
| POST | `/api/debit-notes/:id/submit` / `retry-sync` | | Debit Note (`SUBMITTED`, PENDING -> ERPNext) | 400, 404, 409 |
| GET / POST | `/api/supplier-payments` | `{ supplierId, postingDate, modeOfPayment, bankAccountId?, amount, referenceNo?, referenceDate?, allocations[] }` | Payment (`PAY-XXXX`) | 400, 404, 409 |
| GET | `/api/supplier-payments/:id` | | Payment | 400, 404 |
| POST | `/api/supplier-payments/:id/submit` / `retry-sync` | | Payment (`SUBMITTED`, PENDING -> ERPNext) | 400, 404, 409 |

## 11. Wrapper API: purchase (built 2026-12-16)
Service token and `X-Tenant-Id` required.

| Method | Path | Body | Result |
|---|---|---|---|
| PUT | `/api/v1/purchase-invoices/{ref}` | invoice + GST + TDS (`update_stock: 0`) | `{ erpName }` |
| PUT | `/api/v1/debit-notes/{ref}` | debit note (`is_return: 1`, `return_against`, `update_outstanding_for_self: 0`, `update_stock: 0`) | `{ erpName }` |
| PUT | `/api/v1/supplier-payments/{ref}` | payment (`Payment Entry`, `Pay`, `Supplier`) | `{ erpName }` |

## 12. Backend API: sales (built 2026-12-16)
Bearer JWT required on every route.

| Method | Path | Body / Query | Result | Errors |
|---|---|---|---|---|
| GET / POST | `/api/sales-orders` | `{ customerId, orderDate, expectedDate?, paymentTermsId?, notes?, items[] }` | SO (`SO-XXXX`, app-only) | 400, 404, 409 |
| GET | `/api/sales-orders/:id` | | SO | 400, 404 |
| POST | `/api/sales-orders/:id/submit` / `cancel` | | SO (`SUBMITTED` / `CANCELLED`) | 400, 404, 409 |
| GET / POST | `/api/delivery-notes` | `{ customerId, salesOrderId?, warehouseId, deliveryDate, items[] }` | DLN (`DLN-XXXX`, app-only) | 400, 404, 409 |
| GET | `/api/delivery-notes/:id` | | DLN | 400, 404 |
| POST | `/api/delivery-notes/:id/submit` | | DLN (`SUBMITTED`, deducts local stock) | 400, 404, 409 |
| GET / POST | `/api/sales-returns` | `{ deliveryNoteId, returnDate, reason?, items[] }` | Sales Return (`SRET-XXXX`, app-only) | 400, 404, 409 |
| GET | `/api/sales-returns/:id` | | Sales Return | 400, 404 |
| POST | `/api/sales-returns/:id/submit` | | Sales Return (`SUBMITTED`, adds local stock back) | 400, 404, 409 |
| GET / POST | `/api/sales-invoices` | `{ customerId, salesOrderId?, deliveryNoteId?, postingDate, paymentTermsId?, items[] }` | SI (`SINV-XXXX`, Draft in ERPNext + Credit Limit check) | 400, 404, 409 |
| GET | `/api/sales-invoices/:id` | | SI | 400, 404 |
| POST | `/api/sales-invoices/:id/submit` / `retry-sync` | | SI (`SUBMITTED`, submits ERPNext Draft) | 400, 404, 409 |
| GET / POST | `/api/credit-notes` | `{ salesInvoiceId, postingDate, reason?, items[] }` | Credit Note (`CN-XXXX`, Draft in ERPNext) | 400, 404, 409 |
| GET | `/api/credit-notes/:id` | | Credit Note | 400, 404 |
| POST | `/api/credit-notes/:id/submit` / `retry-sync` | | Credit Note (`SUBMITTED`, submits ERPNext Draft) | 400, 404, 409 |
| GET / POST | `/api/customer-payments` | `{ customerId, postingDate, modeOfPayment, bankAccountId?, amount, referenceNo?, referenceDate?, allocations[] }` | Payment (`REC-XXXX`) | 400, 404, 409 |
| GET | `/api/customer-payments/:id` | | Payment | 400, 404 |
| POST | `/api/customer-payments/:id/submit` / `retry-sync` | | Payment (`SUBMITTED`, PENDING -> ERPNext) | 400, 404, 409 |

## 13. Wrapper API: sales (built 2026-12-16)
Service token and `X-Tenant-Id` required.

| Method | Path | Body | Result |
|---|---|---|---|
| PUT | `/api/v1/sales-invoices/{ref}` | invoice + GST (`update_stock: 0`, supports `DRAFT` -> `SUBMITTED`) | `{ erpName, subtotal, cgstAmount, sgstAmount, igstAmount, totalAmount }` |
| PUT | `/api/v1/credit-notes/{ref}` | credit note (`is_return: 1`, `return_against`, `update_outstanding_for_self: 0`, `update_stock: 0`, supports `DRAFT` -> `SUBMITTED`) | `{ erpName, subtotal, cgstAmount, sgstAmount, igstAmount, totalAmount }` |
| PUT | `/api/v1/customer-payments/{ref}` | payment (`Payment Entry`, `Receive`, `Customer`) | `{ erpName }` |

## 14. Backend API: accounting & GST reports (built 2026-12-16)
Bearer JWT required on every route.

| Method | Path | Query | Result | Errors |
|---|---|---|---|---|
| GET | `/api/reports/purchase-register` | `?fromDate=&toDate=` | `{ summary, invoices, debitNotes }` | 400 |
| GET | `/api/reports/sales-register` | `?fromDate=&toDate=` | `{ summary, invoices, creditNotes }` | 400 |
| GET | `/api/reports/party-outstanding` | `?partyType=CUSTOMER|SUPPLIER` | `{ totalReceivable, totalPayable, receivables, payables }` | 400 |
| GET | `/api/reports/stock-summary` | `?itemId=&warehouseId=` | `[{ item, warehouse, uom, lotNumber, qty }]` | 400 |
| GET | `/api/reports/trial-balance` | `?fromDate=&toDate=` | `{ columns, result }` (from ERPNext) | 400, 404, 409, 502 |
| GET | `/api/reports/profit-and-loss` | `?fromDate=&toDate=` | `{ columns, result }` (from ERPNext) | 400, 404, 409, 502 |
| GET | `/api/reports/balance-sheet` | `?fromDate=&toDate=` | `{ columns, result }` (from ERPNext) | 400, 404, 409, 502 |
| GET | `/api/reports/general-ledger` | `?fromDate=&toDate=&partyType=&party=` | `{ columns, result }` (from ERPNext) | 400, 404, 409, 502 |
| GET | `/api/reports/gst/gstr-1` | `?fromDate=&toDate=` | `{ b2b, b2c, cdnr, hsnSummary }` | 400 |
| GET | `/api/reports/gst/gstr-3b` | `?fromDate=&toDate=` | `{ outwardSupplies, eligibleItc, inwardReverseCharge, netTaxPayable }` | 400 |
| GET | `/api/reports/gst/hsn-summary` | `?fromDate=&toDate=` | `{ outward, inward }` | 400 |

## 15. Wrapper API: accounting reports (built 2026-12-16)
Service token and `X-Tenant-Id` required.

| Method | Path | Query | Result |
|---|---|---|---|
| GET | `/api/v1/reports/accounting/trial-balance` | `?fromDate=&toDate=` | `{ columns, result }` |
| GET | `/api/v1/reports/accounting/profit-and-loss` | `?fromDate=&toDate=` | `{ columns, result }` |
| GET | `/api/v1/reports/accounting/balance-sheet` | `?fromDate=&toDate=` | `{ columns, result }` |
| GET | `/api/v1/reports/accounting/general-ledger` | `?fromDate=&toDate=&partyType=&party=` | `{ columns, result }` |
