import { describe, expect, it } from 'vitest';
import { canOpenRoute, requiredPermissionFor } from '@/lib/route-access';

describe('route access', () => {
  it('maps restricted areas to a permission and leaves the rest open', () => {
    expect(requiredPermissionFor('/companies')).toBe('company:manage');
    expect(requiredPermissionFor('/masters/lists')).toBe('masters:write');
    expect(requiredPermissionFor('/reports')).toBe('reports:view');
    expect(requiredPermissionFor('/customers')).toBeNull();
    expect(requiredPermissionFor('/companiesx')).toBeNull();
  });

  it('allows and blocks by role', () => {
    expect(canOpenRoute('ADMIN', '/companies')).toBe(true);
    expect(canOpenRoute('ACCOUNTANT', '/companies')).toBe(false);
    expect(canOpenRoute('ACCOUNTANT', '/masters')).toBe(true);
    expect(canOpenRoute('OPERATOR', '/masters')).toBe(false);
    expect(canOpenRoute('VIEWER', '/reports')).toBe(true);
    expect(canOpenRoute('VIEWER', '/customers')).toBe(true);
    expect(canOpenRoute(undefined, '/reports')).toBe(false);
  });
});
