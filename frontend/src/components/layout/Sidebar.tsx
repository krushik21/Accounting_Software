'use client';

import {
  BarChart3,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptText,
  Settings,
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
import { useCurrentCompany } from '@/features/companies/hooks/useCompany';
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
    heading: 'Catalog',
    items: [{ label: 'Items & HSN', href: APP_ROUTES.ITEMS, icon: Package }],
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
  {
    heading: 'Settings',
    items: [
      {
        label: 'Company Settings',
        href: APP_ROUTES.COMPANIES,
        icon: Settings,
        requiredPermission: 'company:manage',
      },
      {
        label: 'Default Masters',
        href: APP_ROUTES.MASTERS,
        icon: Layers,
        requiredPermission: 'masters:write',
      },
    ],
  },
];

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuthContext();
  const { data: company } = useCurrentCompany(Boolean(user));

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        !item.requiredPermission ||
        !user ||
        hasPermission(user.role, item.requiredPermission),
    ),
  })).filter((group) => group.items.length > 0);

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col border-r border-slate-200 bg-white">
        <div
          className={cn(
            'flex h-14 items-center border-b border-slate-200 transition-all duration-200',
            isCompact ? 'justify-center px-2' : 'justify-between px-4',
          )}
        >
          {!isCompact ? (
            <Link href={APP_ROUTES.DASHBOARD} className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
                <FileSpreadsheet className="h-4 w-4" />
              </div>
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {publicEnv.appName}
                </span>
                <span className="block text-[11px] font-medium text-blue-600">GST &amp; ERP</span>
              </div>
            </Link>
          ) : null}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600"
            >
              <Menu className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Main navigation">
          {visibleGroups.map((group) => (
            <div key={group.heading}>
              {!isCompact ? (
                <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.heading}
                </p>
              ) : null}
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
                        title={isCompact ? item.label : undefined}
                        className={cn(
                          'flex items-center rounded-lg py-2 text-sm font-medium transition-all duration-150',
                          isCompact ? 'justify-center px-2' : 'gap-2.5 px-3',
                          isActive
                            ? 'bg-blue-50 text-blue-700'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                        )}
                      >
                        <Icon
                          className={cn(
                            'h-4 w-4 shrink-0',
                            isActive ? 'text-blue-600' : 'text-slate-400',
                          )}
                        />
                        {!isCompact ? <span className="truncate">{item.label}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-2.5">
          {isCompact ? (
            <div
              title={company ? `${company.name} (${company.syncStatus})` : 'Company not configured'}
              className="flex items-center justify-center rounded-lg border border-blue-100 bg-blue-50/60 py-2"
            >
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  company?.accountingReady
                    ? 'bg-emerald-500'
                    : company?.syncStatus === 'FAILED'
                      ? 'bg-red-500'
                      : 'bg-amber-500',
                )}
              />
            </div>
          ) : (
            <Link
              href={APP_ROUTES.COMPANIES}
              onClick={onCloseMobile}
              className="block rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5 transition-colors hover:bg-blue-50"
            >
              <p className="truncate text-xs font-semibold text-blue-900">
                {company ? company.name : 'Company Setup Required'}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-blue-700">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    company?.accountingReady
                      ? 'bg-emerald-500'
                      : company?.syncStatus === 'FAILED'
                        ? 'bg-red-500'
                        : 'bg-amber-500',
                  )}
                />
                {company
                  ? company.accountingReady
                    ? 'Accounting Ready'
                    : `Sync ${company.syncStatus}`
                  : 'Click to set up company'}
              </p>
            </Link>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={cn(
          'hidden shrink-0 transition-[width] duration-200 ease-in-out lg:block',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      <div
        className={cn(
          'fixed inset-0 z-40 flex transition-opacity duration-200 lg:hidden',
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
          onClick={onCloseMobile}
        />
        <aside
          className={cn(
            'relative z-50 w-64 transition-transform duration-200 ease-out',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          {renderSidebarContent(true)}
        </aside>
      </div>
    </>
  );
}
