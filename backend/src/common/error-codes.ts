/** Standard error codes used by the Main Backend API (same shape as the Wrapper API, docs/API/API_DOCUMENTATION.md §1). */
export enum ErrorCode {
  VALIDATION_FAILED = 'VALIDATION_FAILED',
  NOT_FOUND = 'NOT_FOUND',
  DUPLICATE = 'DUPLICATE',
  CONFLICT_STATE = 'CONFLICT_STATE',
  TENANT_NOT_FOUND = 'TENANT_NOT_FOUND',
  TENANT_INACTIVE = 'TENANT_INACTIVE',
  UNAUTHORIZED_SERVICE = 'UNAUTHORIZED_SERVICE',
  UNAUTHENTICATED = 'UNAUTHENTICATED',
  FORBIDDEN = 'FORBIDDEN',
  /** Too many wrong passwords: sign-in is paused for a while. */
  ACCOUNT_LOCKED = 'ACCOUNT_LOCKED',
  ACCOUNTING_ENGINE_ERROR = 'ACCOUNTING_ENGINE_ERROR',
  ENGINE_VALIDATION_ERROR = 'ENGINE_VALIDATION_ERROR',
  ENGINE_UNAVAILABLE = 'ENGINE_UNAVAILABLE',
  ENGINE_PERMISSION_DENIED = 'ENGINE_PERMISSION_DENIED',
  TIMEOUT = 'TIMEOUT',
  IDEMPOTENCY_KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED',
  /** Sync only: a record this one needs (main item, option) is not in accounting yet; retried later. */
  DEPENDENCY_PENDING = 'DEPENDENCY_PENDING',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

export interface ErrorDetail {
  field?: string;
  issue: string;
}

/** Error raised anywhere in the Main Backend; converted to the standard error envelope by the exception filter. */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly httpStatus: number,
    public readonly retryable = false,
    public readonly details: ErrorDetail[] = [],
  ) {
    super(message);
  }
}
