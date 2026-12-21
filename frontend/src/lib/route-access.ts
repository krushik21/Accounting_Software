import { APP_ROUTES } from '@/constants/routes';
import { hasPermission, type PermissionAction } from '@/lib/permissions';
import type { UserRole } from '@/types/common.types';

/**
 * Who may open which page. The sidebar and the page guard both read this one table, so a link is
 * never shown to someone who would be turned away, and typing the address does not get around it.
 * A path with no rule is open to every signed-in user (their write buttons are still permission-gated).
 *
 * NOTE: this is a convenience for users, not security. The backend must enforce roles itself.
 */
const ROUTE_RULES: { prefix: string; permission: PermissionAction }[] = [
  { prefix: APP_ROUTES.COMPANIES, permission: 'company:manage' },
  { prefix: APP_ROUTES.MASTERS, permission: 'masters:write' },
  { prefix: APP_ROUTES.REPORTS, permission: 'reports:view' },
];

export function requiredPermissionFor(pathname: string): PermissionAction | null {
  const rule = ROUTE_RULES.find(
    (r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`),
  );
  return rule?.permission ?? null;
}

export function canOpenRoute(role: UserRole | undefined | null, pathname: string): boolean {
  const needed = requiredPermissionFor(pathname);
  return needed === null || hasPermission(role, needed);
}
