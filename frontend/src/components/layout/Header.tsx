'use client';

import { LogOut, Menu, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/features/auth/hooks/useAuth';
import { useAuthContext } from '@/providers/AuthProvider';
import { Breadcrumbs } from './Breadcrumbs';

export interface HeaderProps {
  onOpenMobileNav: () => void;
}

function getInitials(email: string | undefined): string {
  if (!email) return 'U';
  const local = email.split('@')[0] ?? 'U';
  return local.slice(0, 2).toUpperCase();
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const { user, isLoading } = useAuthContext();
  const logoutMutation = useLogout();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        <Breadcrumbs />
      </div>

      <div className="flex items-center gap-2.5">
        {user?.role ? (
          <span className="hidden items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            {user.role}
          </span>
        ) : null}

        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pr-3 pl-1.5">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white">
            {isLoading ? '…' : getInitials(user?.email)}
          </div>
          <span className="hidden max-w-44 truncate text-xs font-medium text-slate-700 sm:inline">
            {isLoading ? 'Loading...' : (user?.email ?? 'Signed out')}
          </span>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => logoutMutation.mutate()}
          disabled={logoutMutation.isPending}
          aria-label="Sign out"
          className="text-slate-600 hover:text-red-600"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
      </div>
    </header>
  );
}
