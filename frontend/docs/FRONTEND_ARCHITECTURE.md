# Frontend Architecture

## System Boundaries

`Next.js Frontend` → `Next.js BFF (/api/*)` → `Main NestJS Backend (:3001/api)` → `ERPNext Wrapper (:3002)` → `ERPNext v16`

- The browser **never** communicates directly with ERPNext, the ERPNext Wrapper, PostgreSQL, or MariaDB.
- Authentication tokens are stored exclusively in `HttpOnly; SameSite=Lax` cookies managed by Next.js Route Handlers (Phase 2), never in `localStorage`.

## Layer Architecture

1. **App Router (`src/app/`)**: Thin pages, route groups `(auth)` and `(dashboard)`, layouts, loading/error/not-found boundaries.
2. **Shared Component System (`src/components/`)**: UI primitives (`ui/`), accounting display helpers (`common/`), `DataTable` (`tables/`), `FormField`/`FormActions` (`forms/`), feedback states (`feedback/`), and `MainLayout` (`layout/`).
3. **Feature Modules (`src/features/`)**: Domain-isolated modules (`components/`, `hooks/`, `services/`, `schemas/`, `types/`, `constants/`, `index.ts`).
4. **Centralized API (`src/services/api/`)**: `browser-api-client.ts`, `server-api-client.ts`, `api-error.ts`, and `api-endpoints.ts`.

## Visual Design System

- **Theme**: Enterprise **White + Blue** (`#ffffff` / `#f8fafc` surfaces, `#2563eb` primary accent, `#0f172a` slate text, `#e2e8f0` borders).
- **Numerals**: `tabular-nums` with `en-IN` INR (`₹`) formatting for all financial tables and KPI cards.
