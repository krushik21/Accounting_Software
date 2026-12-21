'use client';

import { FileSpreadsheet, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { publicEnv } from '@/config/environment';
import { useLogout } from '@/features/auth/hooks/useAuth';
import { useAuthContext } from '@/providers/AuthProvider';

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { user } = useAuthContext();
  const logout = useLogout();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold">{publicEnv.appName}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden max-w-56 truncate text-xs text-slate-600 sm:inline">
            {user?.email}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="text-slate-600 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
