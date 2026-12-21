# API Integration

## Backend Envelope Contract

All Main NestJS Backend responses follow:

- **Success**: `{ success: true, data: T, meta: { correlationId: string } }`
- **Error**: `{ success: false, error: { code, message, details: [{ field?, issue }], retryable }, meta: { correlationId } }`

## Client Rules

- Feature services (`src/features/<name>/services/`) must use `browserApiClient` and `unwrapApiResponse<T>()`.
- UI components and pages must **never** import `axios` or call `fetch` directly.
- Errors are normalized by `normalizeApiError()` into `ApiClientError`, preserving `code`, `details`, `retryable`, and `correlationId`.
- All endpoint paths are centralized in `src/services/api/api-endpoints.ts`.
