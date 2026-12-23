'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, PlugZap } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { APP_ROUTES } from '@/constants/routes';
import { ApiClientError } from '@/services/api/api-error';
import { useReplaceConnection, useTestConnection } from '../hooks/useCompany';
import { changeKeySchema, type ChangeKeyFormValues } from '../schemas/company.schema';
import type { Company, ConnectionTestResult } from '../types/company.types';
import { ConnectionChecklist } from './ConnectionChecklist';

/** Where this company's accounting lives, and a way to change the key (never the site). */
export function ConnectionCard({ company, canEdit }: { company: Company; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  const testMutation = useTestConnection();
  const replaceMutation = useReplaceConnection();
  const { connection } = company;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangeKeyFormValues>({
    resolver: zodResolver(changeKeySchema),
    defaultValues: { apiKey: '', apiSecret: '' },
  });
  const apiError = replaceMutation.error instanceof ApiClientError ? replaceMutation.error : null;

  const close = () => {
    setOpen(false);
    setResult(null);
    reset();
    replaceMutation.reset();
  };

  const withSite = (v: ChangeKeyFormValues) => ({
    baseUrl: connection.baseUrl ?? '',
    siteName: connection.siteName ?? '',
    ...v,
  });

  const onSubmit = async (v: ChangeKeyFormValues) => {
    const tested = await testMutation.mutateAsync(withSite(v));
    setResult(tested);
    if (!tested.ok) return;
    replaceMutation.mutate(withSite(v), { onSuccess: close });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PlugZap className="h-4 w-4 text-blue-600" />
              <div>
                <CardTitle>Accounting Connection</CardTitle>
                <CardDescription>The ERPNext site this company keeps its books in</CardDescription>
              </div>
            </div>
            {canEdit && connection.own ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                Change Key
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {company.awaitingConnection ? (
            <div className="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="text-slate-600">
                Waiting for the ERPNext address and key. The company is saved; setup in accounting
                starts once they are added
                {connection.siteName ? (
                  <>
                    {' '}
                    for the site <span className="font-mono">{connection.siteName}</span>
                  </>
                ) : null}
                .
              </p>
              {canEdit ? (
                <Link
                  href={`${APP_ROUTES.COMPANIES}/${company.id}/setup`}
                  className={buttonVariants({ size: 'sm' })}
                >
                  Finish setup
                </Link>
              ) : null}
            </div>
          ) : connection.own ? (
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">ERPNext Address</dt>
                <dd className="mt-1 break-all text-slate-900">{connection.baseUrl}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Site Name</dt>
                <dd className="mt-1 text-slate-900">{connection.siteName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">API Key</dt>
                <dd className="mt-1 font-mono text-slate-900">{connection.keyHint}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">
              This company uses the shared accounting site that was set up before every company got
              its own. Moving it to its own site is a separate step.
            </p>
          )}
        </CardContent>
      </Card>

      <Drawer
        open={open}
        onClose={close}
        isDirty={false}
        size="md"
        title="Change Key"
        description="Use a new key and secret for the same ERPNext site. The site itself cannot be changed."
      >
        <DrawerForm
          onSubmit={handleSubmit(onSubmit)}
          body={
            <>
              <ErrorBanner error={apiError} />
              <FormField label="ERPNext Address" htmlFor="chg-url">
                <Input
                  id="chg-url"
                  readOnly
                  value={connection.baseUrl ?? ''}
                  className="bg-slate-50"
                />
              </FormField>
              <FormField label="Site Name" htmlFor="chg-site">
                <Input
                  id="chg-site"
                  readOnly
                  value={connection.siteName ?? ''}
                  className="bg-slate-50"
                />
              </FormField>
              <FormField
                label="New API Key"
                htmlFor="chg-key"
                required
                error={errors.apiKey?.message}
              >
                <Input
                  id="chg-key"
                  autoComplete="off"
                  className="font-mono"
                  {...register('apiKey')}
                />
              </FormField>
              <FormField
                label="New API Secret"
                htmlFor="chg-secret"
                required
                error={errors.apiSecret?.message}
              >
                <Input
                  id="chg-secret"
                  type="password"
                  autoComplete="new-password"
                  className="font-mono"
                  {...register('apiSecret')}
                />
              </FormField>
              {result ? <ConnectionChecklist result={result} /> : null}
            </>
          }
          footer={
            <FormActions
              onCancel={close}
              submitLabel="Test & Save Key"
              isSubmitting={testMutation.isPending || replaceMutation.isPending}
            />
          }
        />
      </Drawer>
    </>
  );
}
