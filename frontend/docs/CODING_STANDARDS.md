# Coding Standards

- **TypeScript**: `strict: true`. Never use `any`; use `unknown` and narrow types safely.
- **Server vs Client Components**: Default to React Server Components. Add `'use client'` only for interactivity, hooks, or browser APIs.
- **Thin Pages**: `page.tsx` files must remain thin wrappers rendering a feature component.
- **Formatting & Linting**: Run `yarn lint`, `yarn typecheck`, and `yarn format:check` before committing.
- **No Duplication**: Reuse `DataTable`, `FormField`, `PageHeader`, `StatusBadge`, `CurrencyDisplay`, and `DateDisplay` across all modules.

## Foundation rules (added with the frontend foundation PR)

- **API types.** `src/types/api.generated.ts` is generated from `backend/openapi.json` (`yarn api:types`); never edit it. The backend test `openapi-snapshot` fails when a controller changes without the snapshot (`UPDATE_OPENAPI=1 yarn test:e2e openapi-snapshot`), and CI runs `yarn api:check` so the frontend file cannot drift. `tests/unit/api-contract.test.ts` makes the compiler check that what the frontend sends fits the backend's request types: add a line there for each new request type.
  Responses are still typed by hand because the backend documents them with examples only. Add real response classes in the backend (`@ApiProperty` DTOs) and replace the hand types as screens are built.
- **Money.** Use `lib/money.ts` for every amount: `parseMoney` for typed text, `sumMoney` / `percentOf` / `compareMoney` for arithmetic, `formatINR` for display. Never add or compare rupee amounts with plain `+` or `<`, and never `Number()` an amount field.
- **Route access.** Add a page's required permission to `lib/route-access.ts`; the sidebar and `RouteGuard` both read it. This is a convenience for users, not security: the backend must enforce roles.
- **Form errors.** Show failed saves with `components/forms/ErrorBanner`, put server field errors under inputs with `lib/form-errors.applyServerFieldErrors`, and show used/locked values with `LockedField` (never `disabled`, which drops the value on submit).
- **CI.** The `frontend` job runs API-type check, `format:check`, lint, typecheck, tests and build on every PR that touches `frontend/` or `backend/openapi.json`.
