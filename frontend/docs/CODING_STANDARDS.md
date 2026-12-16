# Coding Standards

- **TypeScript**: `strict: true`. Never use `any`; use `unknown` and narrow types safely.
- **Server vs Client Components**: Default to React Server Components. Add `'use client'` only for interactivity, hooks, or browser APIs.
- **Thin Pages**: `page.tsx` files must remain thin wrappers rendering a feature component.
- **Formatting & Linting**: Run `yarn lint`, `yarn typecheck`, and `yarn format:check` before committing.
- **No Duplication**: Reuse `DataTable`, `FormField`, `PageHeader`, `StatusBadge`, `CurrencyDisplay`, and `DateDisplay` across all modules.
