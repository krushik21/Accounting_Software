# Folder Structure

```text
frontend/
├── docs/                       # Frontend architecture & developer guides
├── public/                     # Static assets
├── src/
│   ├── app/                    # Next.js App Router pages, layouts, boundaries
│   │   ├── (dashboard)/        # Authenticated accounting workspace
│   │   └── ...
│   ├── components/
│   │   ├── ui/                 # Base UI primitives (Button, Input, Card, Table, Dialog...)
│   │   ├── common/             # PageHeader, SearchInput, StatusBadge, CurrencyDisplay, DateDisplay
│   │   ├── tables/             # Reusable DataTable & TablePagination
│   │   ├── forms/              # FormField, FormActions
│   │   ├── feedback/           # LoadingState, EmptyState, ErrorState, ConfirmDialog
│   │   └── layout/             # Sidebar, Header, Breadcrumbs, MainLayout
│   ├── config/                 # Public & server-only environment helpers
│   ├── constants/              # App routes & shared constants
│   ├── features/               # Business feature modules (dashboard, customers, etc.)
│   ├── hooks/                  # Shared React hooks (useDebounce, usePagination)
│   ├── lib/                    # Formatting & utility functions (currency, date, cn)
│   ├── providers/              # QueryProvider, AppProvider
│   ├── services/api/           # Axios browser/server clients, error normalizer, endpoints
│   └── types/                  # Shared API & common TypeScript types
└── tests/
    └── unit/                   # Vitest unit & component tests
```
