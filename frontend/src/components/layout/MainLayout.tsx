'use client';

import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Header } from './Header';
import { RouteGuard } from './RouteGuard';
import { Sidebar } from './Sidebar';

export function MainLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onOpenMobileNav={() => setMobileOpen(true)} />
        <div className="flex-1 overflow-y-auto">
          <main
            key={pathname}
            className="animate-page-enter mx-auto w-full max-w-[110rem] p-4 sm:p-6"
          >
            <RouteGuard>{children}</RouteGuard>
          </main>
        </div>
      </div>
    </div>
  );
}
