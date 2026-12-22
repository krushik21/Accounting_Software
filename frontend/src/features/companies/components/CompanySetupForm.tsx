'use client';

import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, MapPin, PlugZap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { allowAlphanumericUpperOnly, allowDigitsOnly } from '@/lib/input-sanitizers';
import { ApiClientError } from '@/services/api/api-error';
import {
  currentFinancialYearStart,
  gstinProblem,
  normalizeId,
  panFromGstin,
  panHolderType,
  stateNameFromCode,
} from '@/lib/validators/india';
import { useCreateCompany, useTestConnection } from '../hooks/useCompany';
import type { ConnectionTestResult } from '../types/company.types';
import { ConnectionChecklist } from './ConnectionChecklist';
import { ConnectionHelp } from './ConnectionHelp';
import { createCompanySchema, type CreateCompanyFormValues } from '../schemas/company.schema';

export function CompanySetupForm({
  onCreated,
  onCancel,
}: {
  onCreated?: () => void;
  onCancel?: () => void;
}) {
  const createMutation = useCreateCompany();
  const testMutation = useTestConnection();
  // The last test: which values it was for, and how it went. A changed value makes it stale.
  const [tested, setTested] = useState<{ key: string; result: ConnectionTestResult } | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<CreateCompanyFormValues>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: {
      name: '',
      abbreviation: '',
      legalName: '',
      gstin: '',
      stateCode: '',
      booksStartDate: currentFinancialYearStart(),
      addressLine1: '',
      addressLine2: '',
      city: '',
      pincode: '',
      phone: '',
      email: '',
      connection: { baseUrl: '', siteName: '', apiKey: '', apiSecret: '' },
    },
  });

  const gstinValue = normalizeId(watch('gstin') ?? '');
  const booksStart = watch('booksStartDate');
  const stateCode = watch('stateCode');
  useEffect(() => {
    // State is always derived from the GSTIN — the user cannot type a mismatching one.
    if (/^[0-9]{2}/.test(gstinValue)) {
      setValue('stateCode', gstinValue.slice(0, 2), { shouldValidate: true });
    } else {
      setValue('stateCode', '');
    }
  }, [gstinValue, setValue]);

  const gstinComplete = gstinValue.length === 15;
  const gstinIssue = gstinComplete ? gstinProblem(gstinValue) : null;
  const derivedPan = gstinComplete && !gstinIssue ? panFromGstin(gstinValue) : null;

  const apiError = createMutation.error instanceof ApiClientError ? createMutation.error : null;

  const connectionKey = JSON.stringify(watch('connection'));
  const shownTest = tested && tested.key === connectionKey ? tested.result : null;

  const runTest = async (values: CreateCompanyFormValues['connection']) => {
    const result = await testMutation.mutateAsync(values);
    setTested({ key: JSON.stringify(values), result });
    return result;
  };

  const onTestClick = async () => {
    const ok = await trigger('connection');
    if (ok) await runTest(getValues('connection'));
  };

  const onSubmit = async (values: CreateCompanyFormValues) => {
    // The connection is checked before anything is saved; a failed check stays on screen.
    const result = shownTest ?? (await runTest(values.connection));
    if (!result.ok) return;
    createMutation.mutate(values, { onSuccess: () => onCreated?.() });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <ErrorBanner error={apiError} />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Company Identity &amp; GST</CardTitle>
              <CardDescription>
                Legal name, abbreviation, GSTIN, and books start date are locked once synced with
                accounting.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="Company Name" htmlFor="name" required error={errors.name?.message}>
            <Input id="name" placeholder="Shree Krishna Textiles" {...register('name')} />
          </FormField>

          <FormField
            label="Abbreviation"
            htmlFor="abbreviation"
            required
            description="2–10 uppercase letters or digits (used in ledger names)"
            error={errors.abbreviation?.message}
          >
            <Input
              id="abbreviation"
              placeholder="SKT"
              maxLength={10}
              className="uppercase"
              onInput={allowAlphanumericUpperOnly}
              {...register('abbreviation')}
            />
          </FormField>

          <FormField
            label="Registered Legal Name"
            htmlFor="legalName"
            required
            error={errors.legalName?.message}
            className="sm:col-span-2"
          >
            <Input
              id="legalName"
              placeholder="Shree Krishna Textiles Private Limited"
              {...register('legalName')}
            />
          </FormField>

          <FormField
            label="GSTIN"
            htmlFor="gstin"
            required
            error={errors.gstin?.message ?? gstinIssue ?? undefined}
            description={
              derivedPan
                ? `Valid · PAN ${derivedPan} (${panHolderType(derivedPan) ?? 'PAN'}) · ${stateNameFromCode(gstinValue.slice(0, 2)) ?? ''}`
                : 'State and PAN are read from the GSTIN. The check digit is verified.'
            }
          >
            <Input
              id="gstin"
              placeholder="24AAPFU0939F1Z1"
              maxLength={15}
              className="font-mono uppercase"
              onInput={allowAlphanumericUpperOnly}
              {...register('gstin')}
            />
          </FormField>

          <FormField
            label="State (from GSTIN)"
            htmlFor="stateName"
            error={errors.stateCode?.message}
          >
            <Input
              id="stateName"
              readOnly
              tabIndex={-1}
              value={
                stateCode ? `${stateCode} – ${stateNameFromCode(stateCode) ?? 'Unknown state'}` : ''
              }
              placeholder="Filled automatically from GSTIN"
              className="bg-slate-50"
            />
            <input type="hidden" {...register('stateCode')} />
          </FormField>

          <FormField
            label="Books Start Date"
            htmlFor="booksStartDate"
            required
            description={
              booksStart && !booksStart.endsWith('-04-01')
                ? 'Books normally start on 1 April (start of the financial year). Locked after sync.'
                : 'Locked after the company is synced with accounting.'
            }
            error={errors.booksStartDate?.message}
          >
            <Input
              id="booksStartDate"
              type="date"
              min="2017-07-01"
              {...register('booksStartDate')}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Registered Address &amp; Contact</CardTitle>
              <CardDescription>
                You can update address, phone, and email at any time after company setup.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Address Line 1"
            htmlFor="addressLine1"
            required
            error={errors.addressLine1?.message}
            className="sm:col-span-2"
          >
            <Input
              id="addressLine1"
              placeholder="Plot 12, Ring Road"
              {...register('addressLine1')}
            />
          </FormField>

          <FormField
            label="Address Line 2"
            htmlFor="addressLine2"
            error={errors.addressLine2?.message}
            className="sm:col-span-2"
          >
            <Input
              id="addressLine2"
              placeholder="Textile Market Area (optional)"
              {...register('addressLine2')}
            />
          </FormField>

          <FormField label="City" htmlFor="city" required error={errors.city?.message}>
            <Input id="city" placeholder="Surat" {...register('city')} />
          </FormField>

          <FormField label="Pincode" htmlFor="pincode" required error={errors.pincode?.message}>
            <Input
              id="pincode"
              placeholder="395003"
              maxLength={6}
              inputMode="numeric"
              onInput={allowDigitsOnly}
              {...register('pincode')}
            />
          </FormField>

          <FormField label="Phone" htmlFor="phone" error={errors.phone?.message}>
            <Input id="phone" placeholder="+91 98250 00000" {...register('phone')} />
          </FormField>

          <FormField label="Email" htmlFor="email" error={errors.email?.message}>
            <Input
              id="email"
              type="email"
              placeholder="accounts@company.com"
              {...register('email')}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <PlugZap className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Accounting Connection</CardTitle>
              <CardDescription>
                Every company has its own ERPNext site, so its items, parties and books are never
                shared with another company.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ConnectionHelp />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="ERPNext Address"
              htmlFor="erpBaseUrl"
              required
              error={errors.connection?.baseUrl?.message}
              description="For example https://erp.example.com"
            >
              <Input
                id="erpBaseUrl"
                placeholder="https://erp.example.com"
                autoComplete="off"
                {...register('connection.baseUrl')}
              />
            </FormField>
            <FormField
              label="Site Name"
              htmlFor="erpSiteName"
              required
              error={errors.connection?.siteName?.message}
              description="The ERPNext site this company will use"
            >
              <Input
                id="erpSiteName"
                placeholder="acme.localhost"
                autoComplete="off"
                {...register('connection.siteName')}
              />
            </FormField>
            <FormField
              label="API Key"
              htmlFor="erpApiKey"
              required
              error={errors.connection?.apiKey?.message}
            >
              <Input
                id="erpApiKey"
                autoComplete="off"
                className="font-mono"
                {...register('connection.apiKey')}
              />
            </FormField>
            <FormField
              label="API Secret"
              htmlFor="erpApiSecret"
              required
              error={errors.connection?.apiSecret?.message}
              description="Kept safely by the accounting service; never shown again"
            >
              <Input
                id="erpApiSecret"
                type="password"
                autoComplete="new-password"
                className="font-mono"
                {...register('connection.apiSecret')}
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
            ? ['The accounting connection did not pass its checks (see the list above).']
            : []
        }
        submitLabel="Create Company & Sync to Accounting"
        isSubmitting={createMutation.isPending}
        onCancel={onCancel}
      />
    </form>
  );
}
