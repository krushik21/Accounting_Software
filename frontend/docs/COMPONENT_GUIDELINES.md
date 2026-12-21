# Component Guidelines

- **Primitives (`src/components/ui/`)**: Purely presentational, styled with the White + Blue tokens, no business logic.
- **Common (`src/components/common/`)**:
  - `PageHeader`: Standard title, subtitle, and right-aligned action buttons.
  - `CurrencyDisplay`: Always formats INR (`₹`) using `en-IN` grouping and `tabular-nums`.
  - `StatusBadge`: Maps `PENDING`, `SUCCESS`, `FAILED`, `DRAFT`, `SUBMITTED`, `CANCELLED`, `PAID`, `PARTIAL`, `OVERDUE`.
- **Tables (`src/components/tables/DataTable.tsx`)**: Built on `@tanstack/react-table` with built-in loading, error (with `correlationId` & retry), empty state, and server-side pagination.
