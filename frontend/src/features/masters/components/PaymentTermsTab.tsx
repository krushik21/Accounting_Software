'use client';

import { plainSyncError } from '@/lib/sync-error';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarClock, Pencil, Plus, RefreshCw, Star } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCreatePaymentTerms,
  usePaymentTerms,
  useRetryPaymentTermsSync,
  useUpdatePaymentTerms,
} from '../hooks/useMasters';
import { paymentTermsSchema, type PaymentTermsFormValues } from '../schemas/masters.schema';
import type { PaymentTerms } from '../types/masters.types';

export function PaymentTermsTab({ canEdit }: { canEdit: boolean }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentTerms | null>(null);

  const { data: terms, isLoading, error, refetch } = usePaymentTerms();
  const createMutation = useCreatePaymentTerms();
  const updateMutation = useUpdatePaymentTerms();
  const retryMutation = useRetryPaymentTermsSync();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<PaymentTermsFormValues>({
    resolver: zodResolver(paymentTermsSchema),
    defaultValues: { name: '', creditDays: 30, discountPercent: '', discountDays: '', isDefault: false },
  });

  const openCreate = () => {
    setEditing(null);
    createMutation.reset();
    updateMutation.reset();
    reset({
      name: '',
      creditDays: 30,
      discountPercent: '',
      discountDays: '',
      isDefault: (terms?.length ?? 0) === 0,
    });
    setModalOpen(true);
  };

  const openEdit = (item: PaymentTerms) => {
    setEditing(item);
    createMutation.reset();
    updateMutation.reset();
    reset({
      name: item.name,
      creditDays: item.creditDays,
      discountPercent: item.discountPercent == null ? '' : String(Number(item.discountPercent)),
      discountDays: item.discountDays == null ? '' : String(item.discountDays),
      isDefault: item.isDefault,
    });
    setModalOpen(true);
  };

  const onSubmit = (values: PaymentTermsFormValues) => {
    const discount = {
      discountPercent: values.discountPercent ? Number(values.discountPercent) : null,
      discountDays: values.discountDays ? Number(values.discountDays) : null,
    };
    if (editing) {
      updateMutation.mutate(
        {
          id: editing.id,
          input: { creditDays: values.creditDays, isDefault: values.isDefault, ...discount },
        },
        { onSuccess: () => setModalOpen(false) },
      );
      return;
    }
    createMutation.mutate({ ...values, ...discount }, { onSuccess: () => setModalOpen(false) });
  };

  const modalError =
    createMutation.error instanceof ApiClientError
      ? createMutation.error
      : updateMutation.error instanceof ApiClientError
        ? updateMutation.error
        : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Payment Terms</CardTitle>
              <CardDescription>
                Define credit days (0–365) applied to customer and supplier invoices.
              </CardDescription>
            </div>
          </div>

          {canEdit ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add Payment Terms
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <LoadingState label="Loading payment terms..." className="border-0 py-8" />
        ) : error ? (
          <ErrorState
            message={
              error instanceof ApiClientError ? error.message : 'Unable to load payment terms.'
            }
            correlationId={error instanceof ApiClientError ? error.correlationId : undefined}
            onRetry={() => void refetch()}
          />
        ) : !terms || terms.length === 0 ? (
          <EmptyState
            title="No payment terms configured"
            description="Create standard payment terms such as Net 30 Days or Immediate."
            action={
              canEdit ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Add Payment Terms
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {terms.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{item.name}</span>
                    <span className="text-xs font-medium text-slate-500">
                      ({item.creditDays} days
                      {item.discountPercent != null
                        ? `, ${Number(item.discountPercent)}% off if paid in ${item.discountDays} days`
                        : ''}
                      )
                    </span>
                    {item.isDefault ? (
                      <Badge variant="default">
                        <Star className="h-3 w-3" />
                        Default
                      </Badge>
                    ) : null}
                    <StatusBadge status={item.syncStatus} />
                    {!item.isActive ? <StatusBadge status="INACTIVE" /> : null}
                  </div>
                  {item.syncStatus === 'FAILED' && item.syncError ? (
                    <p className="text-xs text-red-600">{plainSyncError(item.syncError)}</p>
                  ) : null}
                </div>

                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {item.syncStatus === 'FAILED' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(item.id)}
                        disabled={retryMutation.isPending}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Sync
                      </Button>
                    ) : null}
                    <Button variant="outline" size="sm" onClick={() => openEdit(item)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog
        isDirty={isDirty}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Payment Terms' : 'Add Payment Terms'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <ErrorBanner error={modalError} />

          <FormField
            label="Template Name"
            htmlFor="terms-name"
            required
            error={errors.name?.message}
          >
            <Input
              id="terms-name"
              placeholder="Net 30 Days"
              readOnly={Boolean(editing)}
              {...register('name')}
            />
          </FormField>

          <FormField
            label="Credit Days (0–365)"
            htmlFor="terms-days"
            required
            error={errors.creditDays?.message}
          >
            <Input
              id="terms-days"
              type="number"
              min={0}
              max={365}
              {...register('creditDays', { valueAsNumber: true })}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Cash discount %"
              htmlFor="terms-discount"
              error={errors.discountPercent?.message}
              description="Optional: for paying early"
            >
              <Input id="terms-discount" inputMode="decimal" placeholder="2" {...register('discountPercent')} />
            </FormField>
            <FormField
              label="If paid within (days)"
              htmlFor="terms-discount-days"
              error={errors.discountDays?.message}
            >
              <Input id="terms-discount-days" inputMode="numeric" placeholder="10" {...register('discountDays')} />
            </FormField>
          </div>

          <label
            htmlFor="terms-default"
            className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 select-none"
          >
            <Checkbox id="terms-default" {...register('isDefault')} />
            <span>Set as default payment terms</span>
          </label>

          <FormActions
            onCancel={() => setModalOpen(false)}
            submitLabel={editing ? 'Save Changes' : 'Create Terms'}
            isSubmitting={createMutation.isPending || updateMutation.isPending}
          />
        </form>
      </Dialog>
    </Card>
  );
}
