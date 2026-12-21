'use client';

import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { zodResolver } from '@hookform/resolvers/zod';
import { ImageIcon, RefreshCw, SlidersHorizontal, Upload } from 'lucide-react';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useCompanyBankAccounts } from '@/features/companies/hooks/useCompany';
import { ApiClientError } from '@/services/api/api-error';
import {
  useMasterList,
  useMasterSettings,
  useRetrySettingsSync,
  useUpdateMasterSettings,
  useUploadPrintImage,
} from '../hooks/useMasters';
import { companySettingsSchema, type CompanySettingsFormValues } from '../schemas/masters.schema';

export function MastersSettingsTab({ canEdit }: { canEdit: boolean }) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);

  const { data: settings, isLoading, error, refetch } = useMasterSettings();
  const { data: bankAccounts } = useCompanyBankAccounts();
  const { data: customerGroups } = useMasterList('CUSTOMER_GROUP');
  const { data: territories } = useMasterList('TERRITORY');

  const updateMutation = useUpdateMasterSettings();
  const uploadMutation = useUploadPrintImage();
  const retryMutation = useRetrySettingsSync();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CompanySettingsFormValues>({
    resolver: zodResolver(companySettingsSchema),
    values: settings
      ? {
          bankTransferAccountId: settings.bankTransferAccountId ?? '',
          chequeAccountId: settings.chequeAccountId ?? '',
          upiAccountId: settings.upiAccountId ?? '',
          defaultCustomerGroupId: settings.defaultCustomerGroupId ?? '',
          defaultTerritoryId: settings.defaultTerritoryId ?? '',
          poRequiredForPurchaseInvoice: settings.poRequiredForPurchaseInvoice,
          soRequiredForSalesInvoice: settings.soRequiredForSalesInvoice,
          supplierBillNoUnique: settings.supplierBillNoUnique,
          negativeStockAllowed: settings.negativeStockAllowed,
          billQtyTolerancePercent: String(settings.billQtyTolerancePercent ?? 0),
          receiptQtyTolerancePercent: String(settings.receiptQtyTolerancePercent ?? 0),
          deliveryQtyTolerancePercent: String(settings.deliveryQtyTolerancePercent ?? 0),
          booksLockedUntil: settings.booksLockedUntil ?? '',
          gstRoundOffPerComponent: settings.gstRoundOffPerComponent,
          termsAndConditions: settings.termsAndConditions ?? '',
          msmeUdyamNo: settings.msmeUdyamNo ?? '',
          lutNo: settings.lutNo ?? '',
          printBankAccountId: settings.printBankAccountId ?? '',
        }
      : undefined,
  });

  if (isLoading) {
    return <LoadingState label="Loading company accounting settings..." />;
  }

  if (error || !settings) {
    const apiErr = error instanceof ApiClientError ? error : null;
    return (
      <ErrorState
        message={apiErr?.message ?? 'Unable to load settings.'}
        correlationId={apiErr?.correlationId}
        onRetry={() => void refetch()}
      />
    );
  }

  const activeBanks = (bankAccounts ?? []).filter((b) => b.isActive);
  const activeGroups = (customerGroups ?? []).filter((g) => g.isActive);
  const activeTerritories = (territories ?? []).filter((t) => t.isActive);

  const onSubmit = (values: CompanySettingsFormValues) => {
    updateMutation.mutate({
      bankTransferAccountId: values.bankTransferAccountId || null,
      chequeAccountId: values.chequeAccountId || null,
      upiAccountId: values.upiAccountId || null,
      defaultCustomerGroupId: values.defaultCustomerGroupId || null,
      defaultTerritoryId: values.defaultTerritoryId || null,
      poRequiredForPurchaseInvoice: values.poRequiredForPurchaseInvoice,
      soRequiredForSalesInvoice: values.soRequiredForSalesInvoice,
      supplierBillNoUnique: values.supplierBillNoUnique,
      negativeStockAllowed: values.negativeStockAllowed,
      billQtyTolerancePercent: Number(values.billQtyTolerancePercent || 0),
      receiptQtyTolerancePercent: Number(values.receiptQtyTolerancePercent || 0),
      deliveryQtyTolerancePercent: Number(values.deliveryQtyTolerancePercent || 0),
      booksLockedUntil: values.booksLockedUntil || null,
      gstRoundOffPerComponent: values.gstRoundOffPerComponent,
      termsAndConditions: values.termsAndConditions?.trim() || null,
      msmeUdyamNo: values.msmeUdyamNo?.trim() || null,
      lutNo: values.lutNo?.trim() || null,
      printBankAccountId: values.printBankAccountId || null,
    });
  };

  const mutationError =
    updateMutation.error instanceof ApiClientError
      ? updateMutation.error
      : uploadMutation.error instanceof ApiClientError
        ? uploadMutation.error
        : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle>Defaults, Business Rules &amp; Print Details</CardTitle>
                  <StatusBadge status={settings.syncStatus} />
                </div>
                <CardDescription>
                  Configure payment mode ledgers, sales defaults, invoice rules, LUT/MSME, and
                  T&amp;C.
                </CardDescription>
              </div>
            </div>

            {settings.syncStatus === 'FAILED' && canEdit ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => retryMutation.mutate()}
                disabled={retryMutation.isPending}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Sync
              </Button>
            ) : null}
          </div>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
            <ErrorBanner error={mutationError} />

            {updateMutation.isSuccess ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                Settings saved and queued for accounting sync.
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Bank Transfer Account" htmlFor="bankTransferAccountId">
                <Select
                  id="bankTransferAccountId"
                  disabled={!canEdit}
                  {...register('bankTransferAccountId')}
                >
                  <option value="">Not selected</option>
                  {activeBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.accountName} ({b.bankName})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Cheque Account" htmlFor="chequeAccountId">
                <Select id="chequeAccountId" disabled={!canEdit} {...register('chequeAccountId')}>
                  <option value="">Not selected</option>
                  {activeBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.accountName} ({b.bankName})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="UPI Account" htmlFor="upiAccountId">
                <Select id="upiAccountId" disabled={!canEdit} {...register('upiAccountId')}>
                  <option value="">Not selected</option>
                  {activeBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.accountName} ({b.bankName})
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Default Customer Group" htmlFor="defaultCustomerGroupId">
                <Select
                  id="defaultCustomerGroupId"
                  disabled={!canEdit}
                  {...register('defaultCustomerGroupId')}
                >
                  <option value="">Not selected</option>
                  {activeGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Default Territory" htmlFor="defaultTerritoryId">
                <Select
                  id="defaultTerritoryId"
                  disabled={!canEdit}
                  {...register('defaultTerritoryId')}
                >
                  <option value="">Not selected</option>
                  {activeTerritories.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Accounting &amp; Inventory Rules
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <Checkbox disabled={!canEdit} {...register('poRequiredForPurchaseInvoice')} />
                  <span>Require Purchase Order for Purchase Invoice</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <Checkbox disabled={!canEdit} {...register('soRequiredForSalesInvoice')} />
                  <span>Require Sales Order for Sales Invoice</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <Checkbox disabled={!canEdit} {...register('supplierBillNoUnique')} />
                  <span>Enforce unique Supplier Bill No.</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <Checkbox disabled={!canEdit} {...register('negativeStockAllowed')} />
                  <span>Allow negative stock</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <Checkbox disabled={!canEdit} {...register('gstRoundOffPerComponent')} />
                  <span>Round off GST per tax component</span>
                </label>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Quantity matching &amp; period lock
              </p>
              <div className="grid gap-4 sm:grid-cols-4">
                <FormField
                  label="Receipt over order (%)"
                  htmlFor="receiptQtyTolerancePercent"
                  description="How far goods received may exceed the purchase order"
                  error={errors.receiptQtyTolerancePercent?.message}
                >
                  <Input
                    id="receiptQtyTolerancePercent"
                    inputMode="decimal"
                    disabled={!canEdit}
                    {...register('receiptQtyTolerancePercent')}
                  />
                </FormField>
                <FormField
                  label="Bill over received (%)"
                  htmlFor="billQtyTolerancePercent"
                  description="How far a purchase bill may exceed what was received"
                  error={errors.billQtyTolerancePercent?.message}
                >
                  <Input
                    id="billQtyTolerancePercent"
                    inputMode="decimal"
                    disabled={!canEdit}
                    {...register('billQtyTolerancePercent')}
                  />
                </FormField>
                <FormField
                  label="Delivery over order (%)"
                  htmlFor="deliveryQtyTolerancePercent"
                  description="How far a delivery may exceed the sales order"
                  error={errors.deliveryQtyTolerancePercent?.message}
                >
                  <Input
                    id="deliveryQtyTolerancePercent"
                    inputMode="decimal"
                    disabled={!canEdit}
                    {...register('deliveryQtyTolerancePercent')}
                  />
                </FormField>
                <FormField
                  label="Books locked until"
                  htmlFor="booksLockedUntil"
                  description="After you file a GST return, set this to the last day of that period. Nothing dated on or before it can be added or cancelled. Blank = no lock."
                >
                  <Input
                    id="booksLockedUntil"
                    type="date"
                    disabled={!canEdit}
                    {...register('booksLockedUntil')}
                  />
                </FormField>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                label="MSME Udyam No."
                htmlFor="msmeUdyamNo"
                error={errors.msmeUdyamNo?.message}
              >
                <Input
                  id="msmeUdyamNo"
                  placeholder="UDYAM-GJ-22-0012345"
                  className="font-mono uppercase"
                  disabled={!canEdit}
                  {...register('msmeUdyamNo')}
                />
              </FormField>

              <FormField label="Export LUT No." htmlFor="lutNo" error={errors.lutNo?.message}>
                <Input
                  id="lutNo"
                  placeholder="AD240326001234A"
                  className="font-mono uppercase"
                  disabled={!canEdit}
                  {...register('lutNo')}
                />
              </FormField>

              <FormField label="Invoice Print Bank Account" htmlFor="printBankAccountId">
                <Select
                  id="printBankAccountId"
                  disabled={!canEdit}
                  {...register('printBankAccountId')}
                >
                  <option value="">None</option>
                  {activeBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.accountName} ({b.ifsc})
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField
              label="Default Invoice Terms & Conditions"
              htmlFor="termsAndConditions"
              error={errors.termsAndConditions?.message}
            >
              <textarea
                id="termsAndConditions"
                rows={3}
                disabled={!canEdit}
                placeholder="1. Goods once sold will not be taken back."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-2xs focus-visible:border-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600/20 focus-visible:outline-none disabled:bg-slate-50"
                {...register('termsAndConditions')}
              />
            </FormField>

            {canEdit ? (
              <FormActions submitLabel="Save Settings" isSubmitting={updateMutation.isPending} />
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-blue-600" />
            <div>
              <CardTitle>Invoice Print Images</CardTitle>
              <CardDescription>
                Upload company logo and authorised signature (PNG/JPG, max 2 MB).
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Company Logo</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {settings.logoFile ? settings.logoFile : 'Not uploaded yet'}
              </p>
            </div>
            {canEdit ? (
              <>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadMutation.mutate({ kind: 'logo', file });
                  }}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={uploadMutation.isPending}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Logo
                </Button>
              </>
            ) : null}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Authorised Signature</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {settings.signatureFile ? settings.signatureFile : 'Not uploaded yet'}
              </p>
            </div>
            {canEdit ? (
              <>
                <input
                  ref={sigInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadMutation.mutate({ kind: 'signature', file });
                  }}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => sigInputRef.current?.click()}
                  disabled={uploadMutation.isPending}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Signature
                </Button>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
