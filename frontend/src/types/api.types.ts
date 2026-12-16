export type BackendErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'DUPLICATE'
  | 'CONFLICT_STATE'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_INACTIVE'
  | 'UNAUTHORIZED_SERVICE'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'ACCOUNTING_ENGINE_ERROR'
  | 'ENGINE_VALIDATION_ERROR'
  | 'ENGINE_UNAVAILABLE'
  | 'ENGINE_PERMISSION_DENIED'
  | 'TIMEOUT'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'DEPENDENCY_PENDING'
  | 'INTERNAL_ERROR';

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiMeta {
  correlationId: string;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: BackendErrorCode | string;
    message: string;
    details: ApiErrorDetail[];
    retryable: boolean;
  };
  meta: ApiMeta;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface PaginatedMeta {
  total: number;
  page: number;
  pageSize: number;
}
