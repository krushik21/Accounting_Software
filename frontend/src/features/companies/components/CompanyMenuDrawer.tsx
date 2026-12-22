'use client';

import { ArrowLeftRight, ChevronRight, LogOut, Trash2, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Drawer } from '@/components/ui/drawer';
import { APP_ROUTES } from '@/constants/routes';
import { useLogout } from '@/features/auth/hooks/useAuth';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { useAuthContext } from '@/providers/AuthProvider';
import type { Company } from '../types/company.types';
import { DeleteCompanyDialog } from './DeleteCompanyDialog';

function MenuRow({
  icon: Icon,
  title,
  hint,
  onClick,
  danger = false,
  disabled = false,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        danger
          ? 'border-red-200 hover:bg-red-50 focus-visible:ring-red-600'
          : 'border-slate-200 hover:bg-slate-50',
      )}
    >
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
          danger ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600',
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn('block text-sm font-medium', danger ? 'text-red-700' : 'text-slate-900')}
        >
          {title}
        </span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
    </button>
  );
}

/** The settings panel behind the company card at the bottom of the sidebar. */
export function CompanyMenuDrawer({
  company,
  open,
  onClose,
}: {
  company: Company;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { user } = useAuthContext();
  const logout = useLogout();
  const [deleting, setDeleting] = useState(false);
  const canDelete = hasPermission(user?.role, 'company:manage');

  // Same reason as the panel itself: the page is kept alive when you leave it, so a Delete dialog
  // left open would be waiting for you on return.
  useEffect(() => () => setDeleting(false), []);

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        size="md"
        title={company.name}
        description="Settings for this company"
      >
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
          <MenuRow
            icon={ArrowLeftRight}
            title="Change company"
            hint="Go back to the list and open another company"
            onClick={() => {
              onClose();
              router.push(APP_ROUTES.COMPANIES);
            }}
          />
          <MenuRow
            icon={LogOut}
            title="Log out"
            hint="Sign out of this browser"
            disabled={logout.isPending}
            onClick={() => {
              // This panel stays alive behind the login page: close it, or it is open on return.
              onClose();
              logout.mutate();
            }}
          />
          {canDelete ? (
            <div className="pt-3">
              <MenuRow
                icon={Trash2}
                title="Delete company"
                hint="Remove it from the app. Only works while nothing is saved in it."
                danger
                onClick={() => setDeleting(true)}
              />
            </div>
          ) : null}
        </div>
      </Drawer>
      <DeleteCompanyDialog
        company={company}
        open={deleting}
        onClose={() => setDeleting(false)}
        onDeleted={() => {
          setDeleting(false);
          onClose();
        }}
      />
    </>
  );
}
