import { describe, expect, it } from 'vitest';
import { hasPermission } from '@/lib/permissions';

describe('hasPermission', () => {
  it('grants full permissions to ADMIN', () => {
    expect(hasPermission('ADMIN', 'company:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'users:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'voucher:submit')).toBe(true);
  });

  it('restricts company and user management for ACCOUNTANT', () => {
    expect(hasPermission('ACCOUNTANT', 'voucher:submit')).toBe(true);
    expect(hasPermission('ACCOUNTANT', 'reports:view')).toBe(true);
    expect(hasPermission('ACCOUNTANT', 'company:manage')).toBe(false);
    expect(hasPermission('ACCOUNTANT', 'users:manage')).toBe(false);
  });

  it('allows OPERATOR to write parties/vouchers but not submit or view reports', () => {
    expect(hasPermission('OPERATOR', 'party:write')).toBe(true);
    expect(hasPermission('OPERATOR', 'voucher:submit')).toBe(false);
    expect(hasPermission('OPERATOR', 'reports:view')).toBe(false);
  });

  it('returns false when role is missing', () => {
    expect(hasPermission(null, 'reports:view')).toBe(false);
  });
});
