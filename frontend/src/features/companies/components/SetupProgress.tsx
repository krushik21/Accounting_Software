'use client';

import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { plainSyncError } from '@/lib/sync-error';
import { useRetryCompanySync } from '../hooks/useCompany';
import type { Company } from '../types/company.types';
import { ConnectionCard } from './ConnectionCard';

const WHAT_IS_SET_UP = [
  'Your company, with the standard Indian chart of accounts',
  'The financial year, April to March',
  'Your registered address and GSTIN',
  'The ledger for tax deducted from your sales (TDS receivable)',
];

/** Step 3 of adding a company: ERPNext is creating its books. Shows progress, or what went wrong. */
export function SetupProgress({ company, canEdit }: { company: Company; canEdit: boolean }) {
  const retry = useRetryCompanySync();
  const failed = company.syncStatus === 'FAILED';
  const trying = company.syncStatus === 'RETRY_REQUIRED';
  const reason = plainSyncError(company.syncError);

  if (failed) {
    return (
      <div className="space-y-6">
        <Card className="border-red-200">
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-red-600" aria-hidden="true" />
              <CardTitle>Setup did not finish</CardTitle>
            </div>
            <CardDescription>
              {reason || 'ERPNext could not finish setting up this company.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-700">
            <p>
              If ERPNext no longer accepts the key, change it below, then press Retry. Setup carries
              on from where it stopped; nothing is created twice.
            </p>
            {canEdit ? (
              <Button type="button" onClick={() => retry.mutate()} disabled={retry.isPending}>
                {retry.isPending ? 'Retrying…' : 'Retry Setup'}
              </Button>
            ) : (
              <p className="text-slate-500">Ask an administrator to retry.</p>
            )}
          </CardContent>
        </Card>
        <ConnectionCard company={company} canEdit={canEdit} />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
          <CardTitle>Setting up {company.name} in ERPNext</CardTitle>
        </div>
        <CardDescription>
          This takes a minute or two, a little longer the first time on a new site. You can leave
          this page: setup carries on in the background, and the company list shows when it is done.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2 text-sm text-slate-700" aria-label="What is being set up">
          {WHAT_IS_SET_UP.map((line) => (
            <li key={line} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
        {trying ? (
          <p
            role="status"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            ERPNext is not answering yet. Trying again by itself.
            {reason ? ` ${reason}` : ''}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
