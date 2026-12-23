'use client';

import { AlertTriangle, Loader2, Server } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError } from '@/services/api/api-error';
import { useCreateSite } from '../hooks/useCompany';
import type { Company, SiteStatus } from '../types/company.types';

/**
 * One button that creates the company's ERPNext site and connects it (REQ-COM-017). The key goes
 * from the ERPNext server to the accounting service; it is never sent to this screen.
 */
export function CreateSiteCard({ company, status }: { company: Company; status: SiteStatus }) {
  const create = useCreateSite(company.id);
  const { mutate, reset } = create;
  const apiError = create.error instanceof ApiClientError ? create.error : null;

  // Once the site exists, asking again saves its key and starts setup. Asked once; "Try Again" after that.
  const finishing = useRef(false);
  useEffect(() => {
    if (status.state !== 'ready' || finishing.current) return;
    finishing.current = true;
    mutate();
  }, [status.state, mutate]);

  const retry = () => {
    reset();
    mutate();
  };

  const creating = status.state === 'creating';
  const connecting = status.state === 'ready' && !create.isError;
  const failed = status.state === 'failed' || (status.state === 'ready' && create.isError);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Server className="h-4 w-4" />
          </div>
          <div>
            <CardTitle>Create the ERPNext site</CardTitle>
            <CardDescription>
              One button creates{' '}
              <span className="font-mono text-xs text-slate-800">
                {company.connection.siteName}
              </span>
              , connects it and sets up the books. There is nothing to copy.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <ErrorBanner error={apiError} />

        {creating || connecting ? (
          <div role="status" className="flex items-start gap-3 text-sm text-slate-700">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-blue-600" />
            <p>
              {creating
                ? 'Creating the site. This usually takes a few minutes. You can leave this page and come back.'
                : 'The site is ready. Connecting it and starting setup…'}
            </p>
          </div>
        ) : null}

        {failed && !apiError ? (
          <div role="alert" className="flex items-start gap-3 text-sm text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              The site could not be created. Try again. If it fails again, whoever looks after your
              ERPNext server can see why.
            </p>
          </div>
        ) : null}

        {creating || connecting ? null : (
          <Button type="button" onClick={retry} disabled={create.isPending}>
            {create.isPending ? 'Starting…' : failed ? 'Try Again' : 'Create ERPNext Site'}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
