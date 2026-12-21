import type { UserRole } from '@/types/common.types';

export type PermissionAction =
  | 'company:manage'
  | 'masters:write'
  | 'party:write'
  | 'voucher:write'
  | 'voucher:submit'
  | 'reports:view'
  | 'users:manage';

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<PermissionAction>> = {
  ADMIN: new Set<PermissionAction>([
    'company:manage',
    'masters:write',
    'party:write',
    'voucher:write',
    'voucher:submit',
    'reports:view',
    'users:manage',
  ]),
  ACCOUNTANT: new Set<PermissionAction>([
    'masters:write',
    'party:write',
    'voucher:write',
    'voucher:submit',
    'reports:view',
  ]),
  OPERATOR: new Set<PermissionAction>(['party:write', 'voucher:write']),
  VIEWER: new Set<PermissionAction>(['reports:view']),
};

export function hasPermission(
  role: UserRole | undefined | null,
  action: PermissionAction,
): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}
