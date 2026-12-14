# erpnext-wrapper

Independent NestJS 12 application (port **3002**). The **only** component that talks to ERPNext (ADR-001). Internal network only. Has its own small PostgreSQL database `erp_wrapper_db` (ADR-011).

## Stack
Node.js 24 · TypeScript (ESM) · NestJS 12 · Prisma 7 (PostgreSQL via `@prisma/adapter-pg`) · `jose` for service tokens · Zod for env validation · Vitest + SWC for tests · Yarn 4.

## Run locally
```bash
cd erpnext-wrapper
corepack enable            # once, with Node 24 active
yarn install               # also runs `prisma generate`
cp .env.example .env       # fill in DB URL (port 5434), ERPNext key/secret, service public key
yarn prisma:deploy         # create/upgrade the Wrapper's tables (tenants) in erp_wrapper_db
yarn start:dev
```

## Testing with Swagger
Set `SWAGGER_ENABLED=true` in `.env` (development only) and open http://localhost:3002/api/v1/docs. Click **Authorize** and paste a token from `yarn token:dev tenant-1`.

## Endpoints so far
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/v1/health` | none | liveness |
| GET | `/api/v1/health/ready` | service token | own DB reachable, ERPNext reachable, ERPNext API key valid |
| POST | `/api/v1/companies` | service token + `X-Tenant-Id` | create the company in ERPNext: company (INR, standard India chart, default warehouses), April–March fiscal year, company address with GSTIN; then registers the tenant. Idempotent, safe to retry |
| GET | `/api/v1/companies/current` | service token + `X-Tenant-Id` | this tenant's company reference |
| PUT | `/api/v1/companies/current/contact` | service token + `X-Tenant-Id` | update address, phone, email on the company address |

Every response uses the standard envelope (`docs/API/API_DOCUMENTATION.md` §1) and echoes `X-Correlation-Id`.

## Service-to-service auth (ADR-012)
Callers send `Authorization: Bearer <JWT>` signed with **Ed25519** (`alg: EdDSA`).
Required claims: `iss` (must be in `SERVICE_AUTH_ALLOWED_ISSUERS`), `aud` = `erpnext-wrapper`, `exp`, `iat`, `jti`; optional `tid` (tenant, must equal `X-Tenant-Id`) and `uid` (acting user, audit only). Max token age 5 minutes.
The Wrapper holds only the caller's **public** key; the Main Backend holds the private key.

```bash
yarn keys:generate          # writes keys/ (git-ignored) and prints the public key for .env
yarn token:dev tenant-1     # DEV ONLY: prints a 5-minute token for Swagger "Authorize" (Yarn 4 has no -s flag; do not add one)
```

## Scripts
`yarn lint` · `yarn typecheck` · `yarn test` (unit) · `yarn test:e2e` · `yarn build` (also regenerates the Prisma client, so a pull that changes the schema builds without an extra step) · `yarn prisma:migrate`

## Rules
- ERPNext URLs and the ERPNext auth header exist only in `src/erpnext/erpnext.client.ts`.
- No business rules here (Main Backend) and no accounting logic (ERPNext).
- Database tables are added only when their design is approved (`docs/DATABASE/DATABASE_DESIGN.md` §3).
