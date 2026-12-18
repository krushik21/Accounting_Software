'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Building2, MapPin } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { useCreateCompany } from '../hooks/useCompany';
import { createCompanySchema, type CreateCompanyFormValues } from '../schemas/company.schema';

export function CompanySetupForm() {
  const createMutation = useCreateCompany();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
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

  const onSubmit = (values: CreateCompanyFormValues) => {
    createMutation.mutate(values);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {apiError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <div className="flex items-start gap-2.5 font-medium">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{apiError.message}</span>
          </div>
          {apiError.details.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-6 text-xs">
              {apiError.details.map((d, idx) => (
                <li key={idx}>
                  {d.field ? <span className="font-semibold">{d.field}: </span> : null}
                  {d.issue}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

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

      <FormActions
        submitLabel="Create Company & Sync to Accounting"
        isSubmitting={createMutation.isPending}
      />
    </form>
  );
}
