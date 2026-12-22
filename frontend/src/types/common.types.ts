/** PROCESSING and RETRY_REQUIRED are in between: being sent now, or failed for now and tried again by itself. */
export type SyncStatus = 'PENDING' | 'PROCESSING' | 'SUCCESS' | 'RETRY_REQUIRED' | 'FAILED';

export type DocumentStatus = 'DRAFT' | 'SUBMITTED' | 'CANCELLED' | 'PAID' | 'PARTIAL' | 'OVERDUE';

export type UserRole = 'ADMIN' | 'ACCOUNTANT' | 'OPERATOR' | 'VIEWER';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  sessionId?: string;
}

export interface SelectOption<T extends string = string> {
  label: string;
  value: T;
}
