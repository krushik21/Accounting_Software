'use client';

import { plainSyncError } from '@/lib/sync-error';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { zodResolver } from '@hookform/resolvers/zod';
import { Layers, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCreateMasterListEntry,
  useDeleteMasterListEntry,
  useMasterList,
  useRetryMasterListEntrySync,
  useUpdateMasterListEntry,
} from '../hooks/useMasters';
import { listEntrySchema, type ListEntryFormValues } from '../schemas/masters.schema';
import type { MasterListEntry, MasterListType } from '../types/masters.types';

const LIST_TABS: { type: MasterListType; label: string }[] = [
  { type: 'CUSTOMER_GROUP', label: 'Customer Groups' },
  { type: 'SUPPLIER_GROUP', label: 'Supplier Groups' },
  { type: 'ITEM_GROUP', label: 'Item Groups' },
  { type: 'TERRITORY', label: 'Territories' },
  { type: 'UOM', label: 'Units (UOM)' },
  { type: 'WAREHOUSE', label: 'Warehouses' },
];

export function MasterListsTab({ canEdit }: { canEdit: boolean }) {
  const [activeType, setActiveType] = useState<MasterListType>('CUSTOMER_GROUP');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MasterListEntry | null>(null);
  const [deleting, setDeleting] = useState<MasterListEntry | null>(null);

  const { data: entries, isLoading, error, refetch } = useMasterList(activeType);
  const createMutation = useCreateMasterListEntry(activeType);
  const updateMutation = useUpdateMasterListEntry(activeType);
  const retryMutation = useRetryMasterListEntrySync(activeType);
  const deleteMutation = useDeleteMasterListEntry(activeType);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ListEntryFormValues>({
    resolver: zodResolver(listEntrySchema),
    defaultValues: { name: '', wholeNumberOnly: false },
  });

  const openModal = (entry: MasterListEntry | null = null) => {
    createMutation.reset();
    updateMutation.reset();
    reset({ name: entry?.name ?? '', wholeNumberOnly: entry?.wholeNumberOnly ?? false });
    setEditing(entry);
    setModalOpen(true);
  };

  const onSubmit = (values: ListEntryFormValues) => {
    const input = activeType === 'UOM' ? values : { name: values.name };
    const done = { onSuccess: () => setModalOpen(false) };
    if (editing) updateMutation.mutate({ id: editing.id, input }, done);
    else createMutation.mutate(input, done);
  };

  const saveError = editing ? updateMutation.error : createMutation.error;
  const modalError = saveError instanceof ApiClientError ? saveError : null;
  const deleteError = deleteMutation.error instanceof ApiClientError ? deleteMutation.error : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Master Lists</CardTitle>
              <CardDescription>
                Groups, territories, and UOMs sync to accounting; warehouses stay local in the app.
              </CardDescription>
            </div>
          </div>

          {canEdit ? (
            <Button size="sm" onClick={() => openModal()}>
              <Plus className="h-4 w-4" />
              Add {LIST_TABS.find((t) => t.type === activeType)?.label.replace(/s$/, '')}
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2">
          {LIST_TABS.map((tab) => (
            <button
              key={tab.type}
              type="button"
              onClick={() => setActiveType(tab.type)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                activeType === tab.type
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent>
        <ErrorBanner error={deleteError} />
        {isLoading ? (
          <LoadingState label="Loading entries..." className="border-0 py-8" />
        ) : error ? (
          <ErrorState
            message={error instanceof ApiClientError ? error.message : 'Unable to load list.'}
            correlationId={error instanceof ApiClientError ? error.correlationId : undefined}
            onRetry={() => void refetch()}
          />
        ) : !entries || entries.length === 0 ? (
          <EmptyState
            title="No entries yet"
            description="Import defaults from ERPNext above or add a new entry."
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{entry.name}</span>
                    <StatusBadge status={entry.syncStatus} />
                    {!entry.isActive ? <StatusBadge status="INACTIVE" /> : null}
                    {activeType === 'UOM' && entry.wholeNumberOnly ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        Whole numbers only
                      </span>
                    ) : null}
                  </div>
                  {entry.syncStatus === 'FAILED' && entry.syncError ? (
                    <p className="text-xs text-red-600">{plainSyncError(entry.syncError)}</p>
                  ) : null}
                </div>

                {canEdit ? (
                  <div className="flex items-center gap-2">
                    {entry.syncStatus === 'FAILED' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(entry.id)}
                        disabled={retryMutation.isPending}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Sync
                      </Button>
                    ) : null}
                    {entry.syncStatus === 'FAILED' && !entry.erpName ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => openModal(entry)}>
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setDeleting(entry)}>
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        updateMutation.mutate({
                          id: entry.id,
                          input: { isActive: !entry.isActive },
                        })
                      }
                      disabled={updateMutation.isPending}
                    >
                      {entry.isActive ? 'Disable' : 'Enable'}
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
        title={`${editing ? 'Edit' : 'Add'} ${LIST_TABS.find((t) => t.type === activeType)?.label.replace(/s$/, '') ?? 'Entry'}`}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <ErrorBanner error={modalError} />

          <FormField label="Name" htmlFor="entry-name" required error={errors.name?.message}>
            <Input id="entry-name" placeholder="Enter name" {...register('name')} />
          </FormField>

          {activeType === 'UOM' ? (
            <label
              htmlFor="wholeNumberOnly"
              className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 select-none"
            >
              <Checkbox id="wholeNumberOnly" {...register('wholeNumberOnly')} />
              <span>Must be whole numbers only (e.g. Roll, Box, Nos)</span>
            </label>
          ) : null}

          <FormActions
            onCancel={() => setModalOpen(false)}
            submitLabel={editing ? 'Save' : 'Add Entry'}
            isSubmitting={createMutation.isPending || updateMutation.isPending}
          />
        </form>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteMutation.mutate(deleting.id, { onSettled: () => setDeleting(null) });
        }}
        title={`Delete "${deleting?.name ?? ''}"?`}
        description="It never reached accounting. This cannot be undone."
        confirmLabel="Delete"
        destructive
        isLoading={deleteMutation.isPending}
      />
    </Card>
  );
}
