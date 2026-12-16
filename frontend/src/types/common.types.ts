export type SyncStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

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
