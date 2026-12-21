# Testing Guidelines

- **Unit & Component Tests**: Vitest + React Testing Library (`frontend/tests/unit/`).
- **Run Commands**:
  - `yarn test` — Run all unit tests once.
  - `yarn typecheck` — Run TypeScript strict type checking (`tsc --noEmit`).
  - `yarn lint` — Run ESLint.
  - `yarn build` — Verify production Next.js build.
- **Scope**: Test formatting utilities (`currency.ts`), error normalization (`api-error.ts`), shared UI components (`StatusBadge`, `DataTable`), and feature hooks/forms as modules are added.
