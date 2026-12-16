'use client';

import {
  BarChart3,
  Building2,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  Package,
  ReceiptText,
  ShoppingCart,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType } from 'react';
import { APP_ROUTES } from '@/constants/routes';
import { publicEnv } from '@/config/environment';
import { hasPermission, type PermissionAction } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { useAuthContext } from '@/providers/AuthProvider';

interface NavItem {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  requiredPermission?: PermissionAction;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Overview',
    items: [{ label: 'Dashboard', href: APP_ROUTES.DASHBOARD, icon: LayoutDashboard }],
  },
  {
    heading: 'Masters',
    items: [
      {
        label: 'Companies',
        href: APP_ROUTES.COMPANIES,
        icon: Building2,
        requiredPermission: 'company:manage',
      },
      {
        label: 'Default Masters',
        href: APP_ROUTES.MASTERS,
        icon: Layers,
        requiredPermission: 'masters:write',
      },
      { label: 'Items & HSN', href: APP_ROUTES.ITEMS, icon: Package },
    ],
  },
  {
    heading: 'Parties',
    items: [
      { label: 'Customers', href: APP_ROUTES.CUSTOMERS, icon: Users },
      { label: 'Suppliers', href: APP_ROUTES.SUPPLIERS, icon: Truck },
    ],
  },
  {
    heading: 'Transactions',
    items: [
      { label: 'Sales', href: APP_ROUTES.SALES, icon: ReceiptText },
      { label: 'Purchases', href: APP_ROUTES.PURCHASES, icon: ShoppingCart },
    ],
  },
  {
    heading: 'Warehouse & GST',
    items: [
      { label: 'Inventory', href: APP_ROUTES.INVENTORY, icon: Warehouse },
      {
        label: 'Reports & GST',
        href: APP_ROUTES.REPORTS,
        icon: BarChart3,
        requiredPermission: 'reports:view',
      },
    ],
  },
];

export interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuthContext();

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        !item.requiredPermission ||
        !user ||
        hasPermission(user.role, item.requiredPermission),
    ),
  })).filter((group) => group.items.length > 0);

  const content = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
        <Link href={APP_ROUTES.DASHBOARD} className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-semibold text-slate-900">{publicEnv.appName}</span>
            <span className="block text-[11px] font-medium text-blue-600">GST &amp; ERP</span>
          </div>
        </Link>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {visibleGroups.map((group) => (
          <div key={group.heading}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.heading}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== APP_ROUTES.DASHBOARD && pathname.startsWith(`${item.href}/`));
                const Icon = item.icon;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onCloseMobile}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      <Icon
                        className={cn('h-4 w-4 shrink-0', isActive ? 'text-blue-600' : 'text-slate-400')}
                      />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5">
          <p className="text-xs font-semibold text-blue-900">Accounting Engine</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-blue-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            ERPNext v16 Connected
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block">{content}</aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64">{content}</aside>
        </div>
      ) : null}
    </>
  );
}
