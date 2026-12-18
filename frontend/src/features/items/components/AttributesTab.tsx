'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Download, Plus, RefreshCw, Tags, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  useFieldArray,
  useForm,
  type Control,
  type FieldErrors,
  type UseFormRegister,
} from 'react-hook-form';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCreateAttribute,
  useImportDefaultAttributes,
  useItemAttributes,
  useRetryAttributeSync,
  useUpdateAttribute,
} from '../hooks/useItems';
import {
  createAttributeSchema,
  manageAttributeSchema,
  type CreateAttributeFormValues,
  type ManageAttributeFormValues,
} from '../schemas/attributes.schema';
import type { ItemAttribute } from '../types/items.types';

const num = (v: number | string | null | undefined) =>
  v === null || v === undefined ? '' : String(Number(v));

function ErrorBanner({ error }: { error: unknown }) {
  if (!(error instanceof ApiClientError)) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{error.message}</span>
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface ValueRowsProps {
  control: Control<any>;
  register: UseFormRegister<any>;
  errors: FieldErrors<any>;
  name: 'values';
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function ValueRows({ control, register, errors, name }: ValueRowsProps) {
  const { fields, append, remove } = useFieldArray({ control, name });
  return (
    <div className="space-y-2">
      {fields.map((f, i) => (
        <div key={f.id} className="grid grid-cols-[1fr_8rem_auto] items-start gap-2">
          <FormField
            label={i === 0 ? 'Value' : ''}
            htmlFor={`v-${i}`}
            error={
              (errors.values as { value?: { message?: string } }[] | undefined)?.[i]?.value?.message
            }
          >
            <Input id={`v-${i}`} placeholder="Red" {...register(`values.${i}.value`)} />
          </FormField>
          <FormField
            label={i === 0 ? 'Short form' : ''}
            htmlFor={`a-${i}`}
            error={
              (errors.values as { abbreviation?: { message?: string } }[] | undefined)?.[i]
                ?.abbreviation?.message
            }
          >
            <Input
              id={`a-${i}`}
              placeholder="RED"
              className="font-mono uppercase"
              maxLength={10}
              {...register(`values.${i}.abbreviation`)}
            />
          </FormField>
          <button
            type="button"
            aria-label={`Remove value ${i + 1}`}
            onClick={() => remove(i)}
            className={`rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 ${i === 0 ? 'mt-6' : ''}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => append({ value: '', abbreviation: '' })}
      >
        <Plus className="h-3.5 w-3.5" />
        Add value
      </Button>
    </div>
  );
}

export function AttributesTab({ canEdit }: { canEdit: boolean }) {
  const { data: attributes, isLoading, error, refetch } = useItemAttributes();
  const importMutation = useImportDefaultAttributes();
  const retryMutation = useRetryAttributeSync();
  const createMutation = useCreateAttribute();
  const updateMutation = useUpdateAttribute();
  const [createOpen, setCreateOpen] = useState(false);
  const [managing, setManaging] = useState<ItemAttribute | null>(null);

  const createForm = useForm<CreateAttributeFormValues>({
    resolver: zodResolver(createAttributeSchema),
    defaultValues: {
      name: '',
      isNumeric: false,
      values: [{ value: '', abbreviation: '' }],
      fromRange: '',
      toRange: '',
      increment: '',
    },
  });
  const createNumeric = createForm.watch('isNumeric');

  const manageForm = useForm<ManageAttributeFormValues>({
    resolver: zodResolver(manageAttributeSchema),
    defaultValues: {
      values: [],
      renames: [],
      fromRange: '',
      toRange: '',
      increment: '',
      isNumeric: false,
      existing: [],
    },
  });
  const { fields: renameFields } = useFieldArray({ control: manageForm.control, name: 'renames' });

  const openCreate = () => {
    createMutation.reset();
    createForm.reset({
      name: '',
      isNumeric: false,
      values: [{ value: '', abbreviation: '' }],
      fromRange: '',
      toRange: '',
      increment: '',
    });
    setCreateOpen(true);
  };

  const openManage = (a: ItemAttribute) => {
    updateMutation.reset();
    const existing = (a.values ?? []).map((v) => ({
      value: v.value,
      abbreviation: v.abbreviation,
    }));
    manageForm.reset({
      values: [],
      renames: existing.map((v) => ({ value: v.value, newValue: v.value })),
      fromRange: num(a.fromRange),
      toRange: num(a.toRange),
      increment: num(a.increment),
      isNumeric: a.isNumeric,
      existing,
    });
    setManaging(a);
  };

  const onCreate = (v: CreateAttributeFormValues) => {
    createMutation.mutate(
      v.isNumeric
        ? {
            name: v.name,
            isNumeric: true,
            fromRange: Number(v.fromRange),
            toRange: Number(v.toRange),
            increment: Number(v.increment),
          }
        : { name: v.name, isNumeric: false, values: v.values },
      { onSuccess: () => setCreateOpen(false) },
    );
  };

  const onManage = (v: ManageAttributeFormValues) => {
    if (!managing) return;
    const input = managing.isNumeric
      ? {
          fromRange: Number(v.fromRange),
          toRange: Number(v.toRange),
          increment: Number(v.increment),
        }
      : {
          addValues: v.values.length ? v.values : undefined,
          renameValues: v.renames
            .filter((r) => r.newValue !== r.value)
            .map((r) => ({ value: r.value, newValue: r.newValue })),
        };
    if ('renameValues' in input && input.renameValues?.length === 0) delete input.renameValues;
    updateMutation.mutate({ id: managing.id, input }, { onSuccess: () => setManaging(null) });
  };

  const apiErr = error instanceof ApiClientError ? error : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Tags className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Item Attributes (Variants)</CardTitle>
              <CardDescription>
                Options such as Colour, Size or Width used to make item variants.
              </CardDescription>
            </div>
          </div>
          {canEdit ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => importMutation.mutate()}
                disabled={importMutation.isPending}
              >
                <Download className="h-4 w-4" />
                {importMutation.isPending ? 'Loading...' : 'Load Default Attributes'}
              </Button>
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Attribute
              </Button>
            </div>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <LoadingState label="Loading attributes..." className="border-0 py-8" />
        ) : apiErr ? (
          <ErrorState
            message={apiErr.message}
            correlationId={apiErr.correlationId}
            onRetry={() => void refetch()}
          />
        ) : !attributes || attributes.length === 0 ? (
          <EmptyState
            icon={<Tags className="h-5 w-5" />}
            title="No attributes configured"
            description="Load the default Colour, Size and Design options, or add your own."
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {attributes.map((attr) => (
              <div
                key={attr.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{attr.name}</span>
                    <StatusBadge status={attr.syncStatus} />
                    {!attr.isActive ? <StatusBadge status="INACTIVE" /> : null}
                  </div>
                  <p className="text-xs text-slate-500">
                    {attr.isNumeric
                      ? `Number range: ${num(attr.fromRange) || 0} to ${num(attr.toRange) || 0}, step ${num(attr.increment) || 1}`
                      : `Values: ${(attr.values ?? []).map((v) => `${v.value} (${v.abbreviation})`).join(', ') || 'None yet'}`}
                  </p>
                  {attr.syncStatus === 'FAILED' && attr.syncError ? (
                    <p className="text-xs text-red-600">{attr.syncError}</p>
                  ) : null}
                </div>
                {canEdit ? (
                  <div className="flex flex-wrap gap-2">
                    {attr.syncStatus === 'FAILED' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(attr.id)}
                        disabled={retryMutation.isPending}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Sync
                      </Button>
                    ) : null}
                    <Button variant="outline" size="sm" onClick={() => openManage(attr)}>
                      Manage
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({ id: attr.id, input: { isActive: !attr.isActive } })
                      }
                    >
                      {attr.isActive ? 'Disable' : 'Enable'}
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
        {!managing ? (
          <div className="mt-3">
            <ErrorBanner
              error={updateMutation.error ?? retryMutation.error ?? importMutation.error}
            />
          </div>
        ) : null}
      </CardContent>

      <Drawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        isDirty={createForm.formState.isDirty}
        size="md"
        title="Add Attribute"
        description="The name cannot be changed later because it names the record in accounting."
      >
        <DrawerForm
          onSubmit={createForm.handleSubmit(onCreate)}
          body={
            <>
              <ErrorBanner error={createMutation.error} />
              <FormField
                label="Name"
                htmlFor="attr-name"
                required
                error={createForm.formState.errors.name?.message}
              >
                <Input id="attr-name" placeholder="Colour" {...createForm.register('name')} />
              </FormField>
              <div
                className="flex gap-4 text-sm text-slate-700"
                role="radiogroup"
                aria-label="Attribute type"
              >
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={!createNumeric}
                    onChange={() => createForm.setValue('isNumeric', false, { shouldDirty: true })}
                  />
                  List of values
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={createNumeric}
                    onChange={() => createForm.setValue('isNumeric', true, { shouldDirty: true })}
                  />
                  Number range (e.g. width)
                </label>
              </div>
              {createNumeric ? (
                <div className="grid grid-cols-3 gap-3">
                  <FormField
                    label="From"
                    htmlFor="attr-from"
                    required
                    error={createForm.formState.errors.fromRange?.message}
                  >
                    <Input
                      id="attr-from"
                      inputMode="decimal"
                      {...createForm.register('fromRange')}
                    />
                  </FormField>
                  <FormField
                    label="To"
                    htmlFor="attr-to"
                    required
                    error={createForm.formState.errors.toRange?.message}
                  >
                    <Input id="attr-to" inputMode="decimal" {...createForm.register('toRange')} />
                  </FormField>
                  <FormField
                    label="Step"
                    htmlFor="attr-step"
                    required
                    error={createForm.formState.errors.increment?.message}
                  >
                    <Input
                      id="attr-step"
                      inputMode="decimal"
                      {...createForm.register('increment')}
                    />
                  </FormField>
                </div>
              ) : (
                <ValueRows
                  control={createForm.control as never}
                  register={createForm.register}
                  errors={createForm.formState.errors}
                  name="values"
                />
              )}
            </>
          }
          footer={
            <FormActions
              onCancel={() => setCreateOpen(false)}
              submitLabel="Create Attribute"
              isSubmitting={createMutation.isPending}
            />
          }
        />
      </Drawer>

      <Drawer
        open={Boolean(managing)}
        onClose={() => setManaging(null)}
        isDirty={manageForm.formState.isDirty}
        size="md"
        title={`Manage ${managing?.name ?? ''}`}
        description={
          managing?.usedByVariants
            ? 'Existing values and ranges are locked because variants use them.'
            : undefined
        }
      >
        <DrawerForm
          onSubmit={manageForm.handleSubmit(onManage)}
          body={
            <>
              <ErrorBanner error={updateMutation.error} />
              {managing?.isNumeric ? (
                <div className="grid grid-cols-3 gap-3">
                  <FormField
                    label="From"
                    htmlFor="m-from"
                    error={manageForm.formState.errors.fromRange?.message}
                  >
                    <Input
                      id="m-from"
                      inputMode="decimal"
                      disabled={managing.usedByVariants}
                      {...manageForm.register('fromRange')}
                    />
                  </FormField>
                  <FormField
                    label="To"
                    htmlFor="m-to"
                    error={manageForm.formState.errors.toRange?.message}
                  >
                    <Input
                      id="m-to"
                      inputMode="decimal"
                      disabled={managing.usedByVariants}
                      {...manageForm.register('toRange')}
                    />
                  </FormField>
                  <FormField
                    label="Step"
                    htmlFor="m-step"
                    error={manageForm.formState.errors.increment?.message}
                  >
                    <Input
                      id="m-step"
                      inputMode="decimal"
                      disabled={managing.usedByVariants}
                      {...manageForm.register('increment')}
                    />
                  </FormField>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-800">Existing values</p>
                    {renameFields.length === 0 ? (
                      <p className="text-xs text-slate-500">No values yet.</p>
                    ) : null}
                    {renameFields.map((f, i) => (
                      <div key={f.id} className="grid grid-cols-[1fr_6rem] items-start gap-2">
                        <FormField
                          label=""
                          htmlFor={`r-${i}`}
                          error={manageForm.formState.errors.renames?.[i]?.newValue?.message}
                        >
                          <Input
                            id={`r-${i}`}
                            aria-label={`Rename ${f.value}`}
                            disabled={managing?.usedByVariants}
                            {...manageForm.register(`renames.${i}.newValue`)}
                          />
                        </FormField>
                        <span className="pt-2 font-mono text-xs text-slate-500">
                          {managing?.values?.[i]?.abbreviation}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-800">Add new values</p>
                    <ValueRows
                      control={manageForm.control as never}
                      register={manageForm.register}
                      errors={manageForm.formState.errors}
                      name="values"
                    />
                  </div>
                </>
              )}
            </>
          }
          footer={
            <FormActions
              onCancel={() => setManaging(null)}
              submitLabel="Save Changes"
              isSubmitting={updateMutation.isPending}
            />
          }
        />
      </Drawer>
    </Card>
  );
}
