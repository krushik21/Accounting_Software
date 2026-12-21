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
      <header className="border-b border-slate-200 bg-white">
        {/* same width and side padding as the page below, so the logo and Sign out line up with its content */}
        <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between px-4 sm:px-8">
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
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
