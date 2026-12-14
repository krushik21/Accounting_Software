# backend (Main Backend)

NestJS 12 application (port **3001**, prefix `/api`) with PostgreSQL `accounting_db`. Owns users, roles, companies, masters, sales and purchase workflows and business rules. **Never calls ERPNext**: all accounting goes through `erpnext-wrapper` via `AccountingEngineClient` (ADR-001).

## Stack
Node.js 24 · TypeScript (ESM) · NestJS 12 · Prisma 7 (`@prisma/adapter-pg`) · `jose` (signed service tokens) · Zod env validation · Vitest + SWC · Yarn 4.

## Run locally
```bash
cd backend
corepack enable            # once, with Node 24 active
yarn install               # also runs `prisma generate`
cp .env.example .env       # DATABASE_URL (port 5434), Wrapper URL, SERVICE_PRIVATE_KEY, AUTH_JWT_SECRET
yarn prisma:deploy         # create/upgrade tables in accounting_db
yarn admin:create          # ONCE: create the first admin (asks for email, name, password; password is hidden)
yarn start:dev
```
`AUTH_JWT_SECRET`: any random string of 32+ characters, e.g. `openssl rand -base64 48`. Never commit it.
`SERVICE_PRIVATE_KEY` is the private half of the key pair made by `erpnext-wrapper$ yarn keys:generate` (newlines escaped as `\n`). The Wrapper only gets the public half.

## Testing with Swagger
Set `SWAGGER_ENABLED=true` in `.env` (development only) and open http://localhost:3001/api/docs.
1. `POST /api/auth/login` with your admin email and password. Copy `data.accessToken`.
2. Click **Authorize**, paste the token, and call any other endpoint. The token lasts 15 minutes; get a new one with `POST /api/auth/refresh` and `data.refreshToken`.

## Endpoints so far
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | liveness |
| GET | `/api/health/ready` | own DB reachable + Wrapper ready (Wrapper DB, ERPNext, ERPNext key) |
| POST | `/api/auth/login` | admin login, returns access + refresh token (public) |
| POST | `/api/auth/refresh` | new access token; refresh token rotated (public) |
| POST | `/api/auth/logout` | ends this session at once |
| GET | `/api/auth/me` | the logged-in admin |
| GET | `/api/admin-users` | list admins |
| POST | `/api/admin-users` | create an admin (password ≥ 8 characters) |
| PATCH | `/api/admin-users/{id}` | `{ "isActive": false }` disables (sessions end at once), `true` re-enables |
| POST | `/api/companies` | set up the company (one only). Saved at once; accounting is set up in the background |
| GET | `/api/companies/current` | the company, `syncStatus` and `accountingReady` |
| PATCH | `/api/companies/current` | change address, phone, email only (send all contact fields; missing optional ones are cleared). Synced in the background |
| POST | `/api/companies/current/retry-sync` | retry the company's FAILED sync now |
| GET | `/api/sync-jobs?status=FAILED` | the sync queue |
| POST | `/api/sync-jobs/{id}/retry` | retry one job |

### Background sync (ADR-007)
Changes that must reach accounting are saved together with a row in `sync_jobs` and sent by the **sync worker** inside this app (every `SYNC_POLL_INTERVAL_MS`). Temporary failures are retried with backoff (`RETRY_REQUIRED`); permanent ones become `FAILED` and need a retry. Log lines: `[SyncWorker] SUCCESS|RETRY_REQUIRED|FAILED job=… op=… correlationId=…`. Turn the worker off with `SYNC_WORKER_ENABLED=false` (tests do).

Every endpoint needs a login (`Authorization: Bearer <accessToken>`) except health, login and refresh. Admin login is ours only: not ERPNext users, not the Wrapper's service tokens (docs/BRD/MODULES/AUTHENTICATION.md).

Logins, logouts and admin changes are written to the log as `[Security]` lines with the correlation ID. There is no audit table (owner decision 2026-12-14).

## Calling the accounting engine
Feature modules inject `AccountingEngineClient` and call `request(method, path, ctx, body)`. It signs a 2-minute Ed25519 token per call (ADR-012) and sends `X-Tenant-Id`, `X-Correlation-Id`, `X-Acting-User-Id` and `Idempotency-Key`. It passes the Wrapper's standard error codes through.

## Scripts
`yarn lint` · `yarn typecheck` · `yarn test` · `yarn test:e2e` · `yarn build` (also regenerates the Prisma client, so a pull that changes the schema builds without an extra step) · `yarn prisma:migrate` (dev) · `yarn prisma:deploy` · `yarn admin:create`

The database e2e tests (`test/auth.e2e-spec.ts`) need `TEST_DATABASE_URL` pointing at an empty throw-away database with migrations applied; they are skipped without it. CI provides one.

## Rules
- No ERPNext URLs, DocType names or credentials in this app.
- Tables are added only when the module's requirements are APPROVED and its design is in `docs/DATABASE/`.
