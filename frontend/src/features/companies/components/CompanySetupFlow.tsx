'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { APP_ROUTES } from '@/constants/routes';
import { hasPermission } from '@/lib/permissions';
import { useAuthContext } from '@/providers/AuthProvider';
import { ApiClientError } from '@/services/api/api-error';
import { useCompanies, useSelectedCompanyId } from '../hooks/useCompany';
import { companyApi } from '../services/company-api';
import { BusinessSetupStep } from './BusinessSetupStep';
import { ConnectCompanyStep } from './ConnectCompanyStep';
import { SetupProgress } from './SetupProgress';
import { SetupSteps, type SetupStage } from './SetupSteps';

/** Where a company's setup screens live. */
export const setupRoute = (companyId: string) => `${APP_ROUTES.COMPANIES}/${companyId}/setup`;

/**
 * Makes this the company the browser works in, so the calls below reach it. Everything cached so far
 * belongs to the company that was chosen before, so it is forgotten.
 */
function useWorkInCompany(companyId: string) {
  const queryClient = useQueryClient();
  const { data: selectedId, isSuccess } = useSelectedCompanyId();
  // The company this page has chosen itself (the remembered one is only known after a reload).
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const alreadySelected = isSuccess && selectedId === companyId;
  const switched = chosen === companyId;

  useEffect(() => {
    if (!isSuccess || alreadySelected || switched) return;
    let cancelled = false;
    companyApi
      .select(companyId)
      .then(() => {
        if (cancelled) return;
        queryClient.clear();
        setChosen(companyId);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e);
      });
    return () => {
      cancelled = true;
    };
  }, [isSuccess, alreadySelected, switched, companyId, queryClient]);

  const state: 'checking' | 'ready' | 'failed' = error
    ? 'failed'
    : alreadySelected || switched
      ? 'ready'
      : 'checking';
  return { state, error };
}

/**
 * Adding a company, after it is saved: connect it to its ERPNext site, watch it being set up, then
 * the optional business details. Which screen shows follows the company's own state, so leaving and
 * coming back from the company list picks up where it stopped.
 */
export function CompanySetupFlow({ companyId }: { companyId: string }) {
  const router = useRouter();
  const { user } = useAuthContext();
  const canManage = hasPermission(user?.role, 'company:manage');
  const { data: companies, isLoading, error, refetch } = useCompanies();
  const work = useWorkInCompany(companyId);
  const company = companies?.find((c) => c.id === companyId);
  // The business details are offered only to someone who watched the books being set up here.
  const [sawSetup, setSawSetup] = useState(false);
  const finished = Boolean(company?.accountingReady);

  if (company && !company.accountingReady && !sawSetup) setSawSetup(true);

  // A company that was already finished when this page opened has nothing left to do here.
  useEffect(() => {
    if (finished && !sawSetup && work.state === 'ready') router.replace(APP_ROUTES.DASHBOARD);
  }, [finished, sawSetup, work.state, router]);

  const loadError = error instanceof ApiClientError ? error : null;
  if (error) {
    return (
      <ErrorState
        message={loadError?.message ?? 'Could not load the company.'}
        correlationId={loadError?.correlationId}
        onRetry={() => void refetch()}
      />
    );
  }
  if (work.state === 'failed') {
    const e = work.error instanceof ApiClientError ? work.error : null;
    return <ErrorState message={e?.message ?? 'Could not open this company.'} />;
  }
  if (isLoading || work.state === 'checking') return <LoadingState label="Opening company..." />;
  if (!company) {
    return (
      <ErrorState message="This company was not found. It may have been removed; go back to the list." />
    );
  }

  const stage: SetupStage = company.awaitingConnection
    ? 'connect'
    : !company.accountingReady
      ? 'books'
      : 'business';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-4">
        <Link
          href={APP_ROUTES.COMPANIES}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          All companies
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Set up {company.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {stage === 'connect'
              ? 'The company is saved. One more step before its books can be set up.'
              : stage === 'books'
                ? 'ERPNext is creating the books for this company.'
                : 'The books are ready. Add a few business details now, or skip and do it later.'}
          </p>
        </div>
        <SetupSteps stage={stage} />
      </div>

      {!canManage ? (
        <ErrorState message="Only an administrator can finish setting up a company." />
      ) : stage === 'connect' ? (
        <ConnectCompanyStep company={company} />
      ) : stage === 'books' ? (
        <SetupProgress company={company} canEdit={canManage} />
      ) : (
        <BusinessSetupStep company={company} />
      )}
    </div>
  );
}
