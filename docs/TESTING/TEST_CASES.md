# Test Cases

Each test case maps to a requirement or setup ticket. Results are recorded with date, environment and commit. History is kept; rows are never overwritten.

## TC-SETUP-010: Full chain health check via Swagger

| Field | Value |
|---|---|
| Ticket / requirements | SETUP-010 (#10); REQ-ARC-010, REQ-ARC-013, REQ-SEC-003, REQ-GEN-004 |
| Environment | Owner's iMac: Node 24.24.0, Yarn 4.19.0, ERPNext 16.63 + India Compliance 16.12 at :8080 (site accounting.localhost), PostgreSQL on :5434 |
| Steps | 1. Start the Wrapper (3002) and backend (3001) with `SWAGGER_ENABLED=true`. 2. In Swagger at http://localhost:3001/api/docs call `GET /api/health/ready` with header `X-Correlation-Id: setup-010`. 3. Call the Wrapper's `/api/v1/health/ready` without a token, then with a `yarn token:dev dev-tenant` token. |
| Expected | Backend returns 200 with database, Wrapper, ERPNext and ERPNext login checks all true, and `meta.correlationId` = setup-010. Wrapper rejects a missing token with 401 and accepts a valid one. `setup-010` appears in both apps' logs. |

### Results

| Date | Commit | Result | Notes |
|---|---|---|---|
| 2026-12-14 | 8bdd32a (main) | PARTIAL | Backend ready 200, all checks true (database, accountingEngine, Wrapper database, erpnext, erpnextAuth), correlationId echoed. Both Swagger pages 200. Wrapper: no token → 401 UNAUTHORIZED_SERVICE; dev token → 200, ERPNext user erpnext-wrapper@accounting.local, caller main-backend. **Failed:** neither app logged the correlation ID. Fix: per-request log line with correlation ID in both apps (this PR). |
| 2026-12-14 | a8baa88 (main) | PASS | Re-run after PR #20. Backend 200, all checks true, correlationId echoed. Logs: backend `GET /api/health/ready 200 275.4ms correlationId=setup-010`; Wrapper `GET /api/v1/health/ready 200 167.6ms correlationId=setup-010`. Both Swagger pages 200. |

## TC-AUTH: Admin login (REQ-AUTH-001..005)

Automated: `backend/test/auth.e2e-spec.ts` (real PostgreSQL), `backend/test/health.e2e-spec.ts`, unit tests in `backend/src/auth/*.spec.ts` and `backend/src/cli/*.spec.ts`. Test names are grouped by requirement ID.

| Requirement | What is checked |
|---|---|
| REQ-AUTH-001 | Login with email (any case) + password returns tokens; wrong password and unknown email give the same 401; malformed body 400; protected routes 401 without or with a bad token; health public; Argon2id hash, no plain password |
| REQ-AUTH-002 | `/auth/me` shows role ADMIN |
| REQ-AUTH-003 | Access token 15 min; refresh rotates (old refresh token rejected); refresh hash stored, 7-day expiry; logout ends access and refresh at once; expired session refused; foreign/expired/garbage tokens rejected |
| REQ-AUTH-004 | Setup command creates the first admin and refuses a second run; input validation; no sign-up endpoint |
| REQ-AUTH-005 | Create admin (createdBy recorded), duplicate email 409, password < 8 chars 400, 8 chars accepted, list; disable cuts access, refresh and login at once; re-enable restores login; cannot disable self 409; unknown id 404, bad id 400 |

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-14 | feature/AUTH-admin-login, sandbox PostgreSQL 16 | PASS | backend unit 16/16, e2e 21/21. Live check: `admin:create` created the first admin and refused a second; login → `/auth/me` 200; no token 401; Swagger 200; `[Security]` log lines with correlation ID. |
| 2026-12-14 | bb5c4c2 (main), owner's iMac | PASS | After PR #30: argon2 built on install; `/health/ready` 200; `/auth/me` without token 401. Owner ran `yarn admin:create` (password hidden), logged in via Swagger and called `/auth/me`: "yes working" (owner). |

## TC-COM: Company setup (REQ-COM-001..007)

Automated: `backend/test/companies.e2e-spec.ts` (real PostgreSQL, Wrapper replaced by a recorder), `backend/src/companies/gstin.spec.ts`, `erpnext-wrapper/test/companies.e2e-spec.ts` (real Wrapper DB, fake ERPNext, real service tokens), `erpnext-wrapper/src/companies/*.spec.ts`.

| Requirement | What is checked |
|---|---|
| REQ-COM-001 | Login required; company saved; accounting called with company id as tenant and a fixed idempotency key; createdBy recorded; Wrapper creates company → fiscal year → address → tenant |
| REQ-COM-002 | Second company refused (409); still one row |
| REQ-COM-003 | GSTIN missing 400; wrong check digit and state mismatch 400 with reasons; nothing saved or sent; PAN derived; known valid GSTINs pass the checksum |
| REQ-COM-004 | ERPNext company INR, India, standard chart; fiscal year April–March (2026-12-01 → 2026-2027; Jan–Mar → previous year); state name from code |
| REQ-COM-005 | Start date required, YYYY-MM-DD only |
| REQ-COM-006 | Contact update goes to accounting first, then saved; locked fields refused (400); accounting down → 502 and nothing changed |
| REQ-COM-007 | Accounting down → FAILED with reason; retry → READY with the same idempotency key; retry when READY 409; Wrapper retry after a mid-way failure creates each ERPNext record once |

### Results
| Date | Commit / env | Result | Notes |
|---|---|---|---|
| 2026-12-14 | feature/COM-company-setup, sandbox PostgreSQL 16 | PASS | backend unit 20, e2e 33; Wrapper unit 30, e2e 8. Live chain backend → Wrapper → fake ERPNext: READY, tenant row ACTIVE, contact update reached the ERPNext address. |
| | iMac, real ERPNext 16 + India Compliance | PENDING | Run after merge (first test against real ERPNext). |

