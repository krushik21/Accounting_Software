'use client';

import { Building2, CalendarDays, Check, MapPin, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/constants/routes';
import { formatDate } from '@/lib/date';
import { stateNameFromCode } from '@/lib/validators/india';
import { toast } from '@/lib/toast';
import { useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/services/api/api-error';
import { companyApi } from '../services/company-api';
import type { Company } from '../types/company.types';
import { useCompanies, useSelectedCompanyId } from '../hooks/useCompany';
import { CompanySetupForm } from './CompanySetupForm';
import { setupRoute } from './CompanySetupFlow';

/** What the card's button says: finishing a company that is not ready goes to its setup screens. */
function buttonLabel(c: Company, current: boolean): string {
  if (c.awaitingConnection) return 'Finish setup';
  if (c.accountingReady) return current ? 'Continue' : 'Open';
  return c.syncStatus === 'FAILED' ? 'Fix setup' : 'View progress';
}

/** What accounting setup looks like to a non-accountant. */
function setupLabel(c: Company): { status: string; label: string } {
  if (c.awaitingConnection) return { status: 'PENDING', label: 'Waiting for ERPNext connection' };
  if (c.accountingReady) return { status: 'READY', label: 'Ready' };
  if (c.syncStatus === 'FAILED') return { status: 'FAILED', label: 'Setup failed' };
  return { status: 'PENDING', label: 'Setting up in accounting' };
}

/** Shown right after sign-in: choose the company to work in, or add one. */
export function CompanyPicker() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: companies, isLoading, error, refetch } = useCompanies();
  const { data: selectedId } = useSelectedCompanyId();
  const [adding, setAdding] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  // A page you leave is kept (hidden) behind the next one, with everything it had on screen. Forget
  // a half-done "Opening…" as it goes, or coming back with "Change company" finds every button off.
  useEffect(() => () => setOpening(null), []);

  async function open(company: Company) {
    setOpening(company.id);
    try {
      await companyApi.select(company.id);
      // Everything on screen belongs to the previous company: forget it.
      queryClient.clear();
      router.push(APP_ROUTES.DASHBOARD);
      router.refresh();
    } catch (e) {
      toast.fromError(e);
      setOpening(null);
    }
  }

  if (adding) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Add a company</h1>
          <p className="mt-1 text-sm text-slate-600">
            Each company has its own books, parties, items and stock. You can switch between them at
            any time.
          </p>
        </div>
        <CompanySetupForm
          onCreated={(created) => {
            // Leave the form behind: coming back to this list must show the list, not the form.
            setAdding(false);
            router.push(setupRoute(created.id));
          }}
          onCancel={() => setAdding(false)}
        />
      </div>
    );
  }

  const apiErr = error instanceof ApiClientError ? error : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Choose a company</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pick the company you want to work in. Everything you see afterwards belongs to it.
          </p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" />
          Add company
        </Button>
      </div>

      {isLoading ? <LoadingState label="Loading companies..." /> : null}
      {error ? (
        <ErrorState
          message={apiErr?.message ?? 'Could not load the companies.'}
          correlationId={apiErr?.correlationId}
          onRetry={() => void refetch()}
        />
      ) : null}
      {companies && companies.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No company yet"
          description="Add your first company to start. You will need its GSTIN."
          action={<Button onClick={() => setAdding(true)}>Add company</Button>}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {(companies ?? []).map((c) => {
          const setup = setupLabel(c);
          const current = c.id === selectedId;
          return (
            <div
              key={c.id}
              className={cn(
                'flex min-h-56 flex-col justify-between gap-5 rounded-xl border bg-white p-5 shadow-xs transition-shadow hover:shadow-md',
                current ? 'border-blue-300 ring-1 ring-blue-200' : 'border-slate-200',
              )}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-slate-900">{c.name}</h2>
                    <p className="truncate text-xs text-slate-500">{c.legalName}</p>
                  </div>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                    {c.abbreviation}
                  </span>
                </div>
                <p className="font-mono text-xs text-slate-600">GSTIN {c.gstin}</p>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  {c.city}, {stateNameFromCode(c.stateCode) ?? c.stateCode}
                </p>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                  Books start {formatDate(c.booksStartDate)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={setup.status} label={setup.label} />
                  {current ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      Working in this one
                    </span>
                  ) : null}
                </div>
              </div>
              <Button
                variant={current ? 'outline' : 'default'}
                onClick={() => (c.accountingReady ? void open(c) : router.push(setupRoute(c.id)))}
                disabled={opening !== null}
              >
                {opening === c.id ? 'Opening…' : buttonLabel(c, current)}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
