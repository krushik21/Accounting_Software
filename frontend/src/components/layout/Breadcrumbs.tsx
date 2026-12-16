'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment } from 'react';
import { APP_ROUTES } from '@/constants/routes';

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  companies: 'Companies',
  masters: 'Default Masters',
  customers: 'Customers',
  suppliers: 'Suppliers',
  items: 'Items & HSN',
  purchases: 'Purchases',
  sales: 'Sales',
  inventory: 'Inventory',
  reports: 'Reports & GST',
  create: 'Create',
};

export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-slate-500">
      <Link href={APP_ROUTES.DASHBOARD} className="hover:text-blue-600">
        Home
      </Link>
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join('/')}`;
        const label = SEGMENT_LABELS[segment] ?? segment;
        const isLast = index === segments.length - 1;

        return (
          <Fragment key={href}>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            {isLast ? (
              <span className="font-medium text-slate-900">{label}</span>
            ) : (
              <Link href={href} className="hover:text-blue-600">
                {label}
              </Link>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
