'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PlugZap } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { LoadingState } from '@/components/feedback/LoadingState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiClientError } from '@/services/api/api-error';
import { useConnectCompany, useSiteStatus, useTestConnection } from '../hooks/useCompany';
import { erpConnectionSchema, type ConnectCompanyFormValues } from '../schemas/company.schema';
import type { Company, ConnectionTestResult } from '../types/company.types';
import { ConnectionChecklist } from './ConnectionChecklist';
import { CreateSiteCard } from './CreateSiteCard';

/**
 * Step 2 of adding a company: the company is saved, now it gets its ERPNext site. Where the server can
 * create sites, one button does it all; pasting a key stays for sites made elsewhere.
 */
export function ConnectCompanyStep({ company }: { company: Company }) {
  const site = useSiteStatus(company.id);
  if (site.isLoading) return <LoadingState label="Checking the ERPNext server..." />;
  if (!site.data?.available) return <PasteKeyForm company={company} />;
  return (
    <div className="space-y-6">
      <CreateSiteCard company={company} status={site.data} />
      {site.data.state === 'none' ? (
        <details className="space-y-4">
          <summary className="cursor-pointer text-sm font-medium text-blue-700">
            I already have a site and its key
          </summary>
          <div className="mt-4">
            <PasteKeyForm company={company} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** For a site made on the ERPNext server by hand: its address, key and secret are typed here. */
function PasteKeyForm({ company }: { company: Company }) {
  const testMutation = useTestConnection();
  const connectMutation = useConnectCompany();
  // The last test: which values it was for, and how it went. A changed value makes it stale.
  const [tested, setTested] = useState<{ key: string; result: ConnectionTestResult } | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<ConnectCompanyFormValues>({
    resolver: zodResolver(erpConnectionSchema),
    defaultValues: {
      baseUrl: '',
      siteName: company.connection.siteName ?? '',
      apiKey: '',
      apiSecret: '',
    },
  });

  const shownTest = tested && tested.key === JSON.stringify(watch()) ? tested.result : null;
  const apiError = connectMutation.error instanceof ApiClientError ? connectMutation.error : null;

  const runTest = async (values: ConnectCompanyFormValues) => {
    const result = await testMutation.mutateAsync(values);
    setTested({ key: JSON.stringify(values), result });
    return result;
  };

  const onTestClick = async () => {
    if (await trigger()) await runTest(getValues());
  };

  const onSubmit = async (values: ConnectCompanyFormValues) => {
    // Checked before anything is saved; a failed check stays on screen.
    const result = shownTest ?? (await runTest(values));
    if (!result.ok) return;
    connectMutation.mutate(values);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <ErrorBanner error={apiError} />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <PlugZap className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Connect to ERPNext</CardTitle>
              <CardDescription>
                {company.name} is saved. Connect it to its own ERPNext site and its books are set up
                for you.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
            <li>
              The ERPNext site{' '}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                {company.connection.siteName}
              </span>{' '}
              must exist, with ERPNext and India Compliance installed. Whoever looks after your
              ERPNext server creates it.
            </li>
            <li>
              Making the site also gives an <strong>API key</strong> and <strong>API secret</strong>
              . Ask the same person for them.
            </li>
            <li>Type the ERPNext address below, paste the key and the secret, and save.</li>
          </ol>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="ERPNext Address"
              htmlFor="erpBaseUrl"
              required
              error={errors.baseUrl?.message}
              description="For example https://erp.example.com"
            >
              <Input
                id="erpBaseUrl"
                placeholder="https://erp.example.com"
                autoComplete="off"
                {...register('baseUrl')}
              />
            </FormField>
            <FormField
              label="Site Name"
              htmlFor="erpSiteName"
              required
              error={errors.siteName?.message}
              description="Change it only if the site was made with a different name"
            >
              <Input id="erpSiteName" autoComplete="off" {...register('siteName')} />
            </FormField>
            <FormField label="API Key" htmlFor="erpApiKey" required error={errors.apiKey?.message}>
              <Input
                id="erpApiKey"
                autoComplete="off"
                className="font-mono"
                {...register('apiKey')}
              />
            </FormField>
            <FormField
              label="API Secret"
              htmlFor="erpApiSecret"
              required
              error={errors.apiSecret?.message}
              description="Kept safely by the accounting service; never shown again"
            >
              <Input
                id="erpApiSecret"
                type="password"
                autoComplete="new-password"
                className="font-mono"
                {...register('apiSecret')}
              />
            </FormField>
          </div>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => void onTestClick()}
              disabled={testMutation.isPending}
            >
              {testMutation.isPending ? 'Testing…' : 'Test Connection'}
            </Button>
            {shownTest?.ok ? (
              <span className="text-sm text-emerald-700">Everything checked out.</span>
            ) : null}
          </div>
          {shownTest ? <ConnectionChecklist result={shownTest} /> : null}
        </CardContent>
      </Card>

      <FormActions
        problems={
          shownTest && !shownTest.ok
            ? ['The ERPNext connection did not pass its checks (see the list above).']
            : []
        }
        submitLabel="Save & Set Up Company"
        isSubmitting={testMutation.isPending || connectMutation.isPending}
      />
    </form>
  );
}
