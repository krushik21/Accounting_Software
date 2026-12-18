'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/feedback/EmptyState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { APP_ROUTES } from '@/constants/routes';
import { canOpenRoute, requiredPermissionFor } from '@/lib/route-access';
import { useAuthContext } from '@/providers/AuthProvider';

/** Shows the page only to roles allowed by lib/route-access; everyone else gets a clear message. */
export function RouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, isLoading } = useAuthContext();

  if (requiredPermissionFor(pathname) === null) return <>{children}</>;
  if (isLoading) return <LoadingState />;
  if (canOpenRoute(user?.role, pathname)) return <>{children}</>;

  return (
    <EmptyState
      icon={<ShieldAlert className="h-5 w-5" />}
      title="You do not have access to this page"
      description="Ask an administrator if you need it. Your role does not include this area."
      action={
        <Link
          href={APP_ROUTES.DASHBOARD}
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          Back to dashboard
        </Link>
      }
    />
  );
}
