# State Management

- **TanStack Query**: All server state (lists, details, reports, mutations, cache invalidation).
- **React Hook Form + Zod**: All form state and schema validation.
- **React `useState` / `useReducer`**: Local UI state (modals, drawers, tabs).
- **URL Search Params**: Shareable pagination, search, and filter state where appropriate.
- **Zustand**: Reserved only for genuine global client-only state when needed. Never duplicate server state in Zustand.
