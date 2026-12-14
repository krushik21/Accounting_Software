# backend (Main Backend)

NestJS 12 application (port **3001**, prefix `/api`) with PostgreSQL `accounting_db`. Owns users, roles, companies, masters, sales and purchase workflows and business rules. **Never calls ERPNext**: all accounting goes through `erpnext-wrapper` via `AccountingEngineClient` (ADR-001).

## Stack
Node.js 24 · TypeScript (ESM) · NestJS 12 · Prisma 7 (`@prisma/adapter-pg`) · `jose` (signed service tokens) · Zod env validation · Vitest + SWC · Yarn 4.

## Run locally
```bash
cd backend
corepack enable            # once, with Node 24 active
yarn install               # also runs `prisma generate`
cp .env.example .env       # DATABASE_URL (port 5434), Wrapper URL, SERVICE_PRIVATE_KEY
yarn start:dev
```
`SERVICE_PRIVATE_KEY` is the private half of the key pair made by `erpnext-wrapper$ yarn keys:generate` (newlines escaped as `\n`). The Wrapper only gets the public half.

## Testing with Swagger
Set `SWAGGER_ENABLED=true` in `.env` (development only) and open http://localhost:3001/api/docs.

## Endpoints so far
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | liveness |
| GET | `/api/health/ready` | own DB reachable + Wrapper ready (Wrapper DB, ERPNext, ERPNext key) |

User authentication is not built yet: it comes with the AUTH module after REQ-AUTH-001 is approved.

## Calling the accounting engine
Feature modules inject `AccountingEngineClient` and call `request(method, path, ctx, body)`. It signs a 2-minute Ed25519 token per call (ADR-012) and sends `X-Tenant-Id`, `X-Correlation-Id`, `X-Acting-User-Id` and `Idempotency-Key`. It passes the Wrapper's standard error codes through.

## Scripts
`yarn lint` · `yarn typecheck` · `yarn test` · `yarn test:e2e` · `yarn build` · `yarn prisma:migrate`

## Rules
- No ERPNext URLs, DocType names or credentials in this app.
- Tables are added only when the module's requirements are APPROVED and its design is in `docs/DATABASE/`.
