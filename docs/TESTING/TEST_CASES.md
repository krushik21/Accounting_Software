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
| | | | Re-run after this PR merges: expect `correlationId=setup-010` in both logs. |
