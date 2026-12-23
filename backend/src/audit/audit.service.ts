import { Injectable, Logger } from '@nestjs/common';

export enum AuditAction {
  LOGIN_SUCCEEDED = 'AUTH_LOGIN_SUCCEEDED',
  LOGIN_FAILED = 'AUTH_LOGIN_FAILED',
  LOGIN_LOCKED = 'AUTH_LOGIN_LOCKED',
  LOGIN_UNLOCKED = 'AUTH_LOGIN_UNLOCKED',
  LOGOUT = 'AUTH_LOGOUT',
  ADMIN_CREATED = 'ADMIN_USER_CREATED',
  ADMIN_DISABLED = 'ADMIN_USER_DISABLED',
  ADMIN_ENABLED = 'ADMIN_USER_ENABLED',
  FIRST_ADMIN_CREATED = 'FIRST_ADMIN_CREATED',
  COMPANY_CREATED = 'COMPANY_CREATED',
  COMPANY_CONTACT_UPDATED = 'COMPANY_CONTACT_UPDATED',
  COMPANY_CONNECTION_CHANGED = 'COMPANY_CONNECTION_CHANGED',
  COMPANY_CONNECTED = 'COMPANY_CONNECTED',
  COMPANY_SITE_REQUESTED = 'COMPANY_SITE_REQUESTED',
  COMPANY_DELETED = 'COMPANY_DELETED',
}

export interface AuditInput {
  action: AuditAction;
  actorUserId?: string | null;
  targetUserId?: string | null;
  email?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  details?: Record<string, string | number | boolean>;
}

/**
 * Security events (logins, logouts, admin changes) written to the application log only.
 * Owner decision 2026-12-14: no audit_events table (REQ-AUTH-006 deprecated). Never logs passwords or tokens.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Security');

  record(input: AuditInput): void {
    const parts = [
      input.action,
      `actor=${input.actorUserId ?? '-'}`,
      `target=${input.targetUserId ?? '-'}`,
      input.email ? `email=${input.email}` : '',
      input.ipAddress ? `ip=${input.ipAddress}` : '',
      ...Object.entries(input.details ?? {}).map(([k, v]) => `${k}=${String(v)}`),
      `correlationId=${input.correlationId ?? '-'}`,
    ].filter(Boolean);
    this.logger.log(parts.join(' '));
  }
}
