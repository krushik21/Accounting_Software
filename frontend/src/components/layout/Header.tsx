'use client';

import { Calendar, Menu, ShieldCheck } from 'lucide-react';
import { Breadcrumbs } from './Breadcrumbs';

export interface HeaderProps {
  onOpenMobileNav: () => void;
}

export function Header({ onOpenMobileNav }: HeaderProps) {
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

      <div className="flex items-center gap-3">
        <div className="hidden items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 sm:flex">
          <Calendar className="h-3.5 w-3.5" />
          <span>FY 2026–27</span>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-2 pr-3">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white">
            CA
          </div>
          <span className="hidden text-xs font-medium text-slate-700 sm:inline">Workspace</span>
          <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
        </div>
      </div>
    </header>
  );
}
