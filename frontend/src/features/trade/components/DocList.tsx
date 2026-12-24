'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge, statusLabel } from '@/components/common/StatusBadge';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { formatINR } from '@/lib/currency';
import { formatDate } from '@/lib/date';
import { plainSyncError } from '@/lib/sync-error';
import { ApiClientError } from '@/services/api/api-error';
import type { DocKind } from '../config';
import { useCancelDoc, useDeleteDoc, useDocPage, useRetryDoc, useSubmitDoc } from '../hooks';
import {
  billingState,
  cancelBlockReason,
  canDeleteDraft,
  docAmount,
  docDate,
  draftIsInAccounting,
  draftNeedsAccounting,
  isLive,
  partyOf,
  returnState,
} from '../lib';
import type { TradeDoc } from '../types';
import { BasicDocForm } from '../forms/BasicDocForm';
import { PaymentDocForm } from '../forms/PaymentDocForm';
import { SourceDocForm } from '../forms/SourceDocForm';
import { CancelDialog } from './CancelDialog';
import { FixPaymentDialog } from './FixPaymentDialog';
import { DocViewDrawer } from './DocViewDrawer';

const isSyncFailed = (d: TradeDoc) =>
  d.syncStatus === 'FAILED' || d.syncStatus === 'RETRY_REQUIRED';

/** An order that already has goods received / delivered cannot be cancelled: the server refuses, so do not offer it. */
function canCancel(kind: DocKind, d: TradeDoc): boolean {
  if (d.status === 'CANCELLED') return false;
  if (kind.key === 'order') return d.status === 'DRAFT' || d.status === 'SUBMITTED';
  return true;
}

/** Whether a submitted bill or invoice is unpaid, partly paid or paid (null for anything else). */
function paymentState(d: TradeDoc, kind: DocKind): 'PAID' | 'PARTIALLY_PAID' | 'UNPAID' | null {
  if (kind.key !== 'invoice' || d.status !== 'SUBMITTED' || d.outstandingAmount == null)
    return null;
  if (Number(d.outstandingAmount) <= 0) return 'PAID';
  return Number(d.paidAmount ?? 0) > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
}

/** The statuses a document of this kind can have (the list is filtered on the server). */
function statusChoices(kind: DocKind): string[] {
  if (kind.key !== 'order') return ['DRAFT', 'SUBMITTED', 'CANCELLED'];
  return kind.side === 'purchase'
    ? ['DRAFT', 'SUBMITTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED']
    : ['DRAFT', 'SUBMITTED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CLOSED', 'CANCELLED'];
}

export function DocList({ kind }: { kind: DocKind }) {
  const submitM = useSubmitDoc(kind);
  const cancelM = useCancelDoc(kind);
  const deleteM = useDeleteDoc(kind);
  const retryM = useRetryDoc(kind);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination({
    initialPageSize: 20,
  });
  const debounced = useDebounce(search.trim(), 300);
  const { data, isLoading, error, refetch } = useDocPage(kind, {
    page,
    pageSize,
    search: debounced,
    status,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TradeDoc | null>(null);
  const [viewing, setViewing] = useState<TradeDoc | null>(null);
  const [toSubmit, setToSubmit] = useState<TradeDoc | null>(null);
  const [toCancel, setToCancel] = useState<TradeDoc | null>(null);
  const [toDelete, setToDelete] = useState<TradeDoc | null>(null);
  const [toFix, setToFix] = useState<TradeDoc | null>(null);

  const rows = data?.docs ?? [];
  const statuses = statusChoices(kind);

  const columns: ColumnDef<TradeDoc, unknown>[] = [
    {
      header: 'Number',
      accessorKey: 'code',
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {row.original.code}
          {row.original.billNo ? (
            <span className="block text-slate-500">bill {row.original.billNo}</span>
          ) : null}
        </span>
      ),
    },
    {
      header: kind.side === 'purchase' ? 'Supplier' : 'Customer',
      cell: ({ row }) => partyOf(row.original),
    },
    { header: 'Date', cell: ({ row }) => formatDate(docDate(row.original, kind)) },
    {
      header: 'Amount',
      meta: { align: 'right' },
      cell: ({ row }) => formatINR(docAmount(row.original)),
    },
    {
      header: 'Status',
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={row.original.status} />
          {paymentState(row.original, kind) ? (
            <StatusBadge status={paymentState(row.original, kind)!} />
          ) : null}
          {kind.syncs && row.original.syncStatus && row.original.status !== 'DRAFT' ? (
            <StatusBadge status={row.original.syncStatus} />
          ) : null}
          {(kind.key === 'order' || kind.key === 'movement') &&
          isLive(row.original) &&
          row.original.status !== 'DRAFT' &&
          billingState(row.original, true) !== 'none' ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                billingState(row.original, true) === 'billed'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
            >
              {billingState(row.original, true) === 'billed' ? 'Billed' : 'Partly billed'}
            </span>
          ) : null}
          {kind.key === 'movement' &&
          isLive(row.original) &&
          returnState(row.original) !== 'none' ? (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-rose-700">
              {returnState(row.original) === 'returned' ? 'Returned' : 'Partly returned'}
            </span>
          ) : null}
          {kind.syncs && row.original.syncError && isSyncFailed(row.original) ? (
            <p className="w-full max-w-xs text-xs text-red-600">
              {plainSyncError(row.original.syncError)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      header: '',
      id: 'actions',
      cell: ({ row }) => {
        const d = row.original;
        return (
          <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            {d.status === 'DRAFT' ? (
              <Button
                size="sm"
                disabled={draftNeedsAccounting(kind.key, d)}
                title={
                  draftNeedsAccounting(kind.key, d)
                    ? 'Accounting has not confirmed the GST on this draft yet'
                    : undefined
                }
                onClick={() => setToSubmit(d)}
              >
                Submit
              </Button>
            ) : null}
            {kind.key === 'payment' && isSyncFailed(d) && d.status === 'SUBMITTED' ? (
              <Button size="sm" variant="outline" onClick={() => setToFix(d)}>
                Correct
              </Button>
            ) : null}
            {kind.syncs && isSyncFailed(d) ? (
              <Button
                size="sm"
                variant="outline"
                disabled={retryM.isPending}
                onClick={() => retryM.mutate(d.id)}
              >
                Retry sync
              </Button>
            ) : null}
            {d.status === 'DRAFT' && ['order', 'movement', 'return'].includes(kind.key) ? (
              <Button size="sm" variant="outline" onClick={() => setEditing(d)}>
                Edit
              </Button>
            ) : null}
            {canDeleteDraft(kind.key, d) ? (
              <Button size="sm" variant="outline" onClick={() => setToDelete(d)}>
                Delete
              </Button>
            ) : null}
            {canCancel(kind, d) && !canDeleteDraft(kind.key, d)
              ? (() => {
                  const why = d.status === 'SUBMITTED' ? cancelBlockReason(kind, d) : null;
                  return (
                    <span title={why ?? undefined}>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(why)}
                        aria-label={why ? `Cancel is not possible: ${why}` : undefined}
                        onClick={() => setToCancel(d)}
                      >
                        Cancel
                      </Button>
                    </span>
                  );
                })()
              : null}
          </div>
        );
      },
    },
  ];

  const apiErr = error instanceof ApiClientError ? error : null;
  const Form =
    kind.key === 'return' || kind.key === 'note'
      ? SourceDocForm
      : kind.key === 'payment'
        ? PaymentDocForm
        : BasicDocForm;

  return (
    <div className="space-y-4">
      <FilterBar
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" />
            New {kind.label.toLowerCase()}
          </Button>
        }
      >
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            resetPage();
          }}
          placeholder="Search number or name"
        />
        <div className="w-44">
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              resetPage();
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </Select>
        </div>
      </FilterBar>

      <DataTable
        data={rows}
        columns={columns}
        isLoading={isLoading}
        error={
          apiErr
            ? { message: apiErr.message, correlationId: apiErr.correlationId }
            : error
              ? { message: 'Unable to load.' }
              : null
        }
        onRetry={() => void refetch()}
        emptyTitle={`No ${kind.tab.toLowerCase()} yet`}
        emptyDescription={`Create the first ${kind.label.toLowerCase()} with the button above.`}
        onRowClick={setViewing}
        pagination={
          data
            ? {
                page: data.page,
                pageSize: data.pageSize,
                total: data.total,
                onPageChange: setPage,
                onPageSizeChange: setPageSize,
              }
            : undefined
        }
      />

      {/* a failed submit / cancel / retry must be seen: show the server's reason as a toast */}
      <ErrorBanner error={submitM.error ?? cancelM.error ?? retryM.error ?? deleteM.error} />

      {creating ? <Form kind={kind} open onClose={() => setCreating(false)} /> : null}
      {editing ? (
        <Form
          key={editing.id}
          kind={kind}
          open
          editing={editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <DocViewDrawer kind={kind} doc={viewing} onClose={() => setViewing(null)} />
      {toFix ? <FixPaymentDialog kind={kind} doc={toFix} onClose={() => setToFix(null)} /> : null}

      <ConfirmDialog
        open={Boolean(toSubmit)}
        onClose={() => setToSubmit(null)}
        title={`Submit ${toSubmit?.code ?? ''}?`}
        description={
          kind.key === 'note' && toSubmit?.excessOverOwed
            ? `${formatINR(toSubmit.excessOverOwed)} of this note is more than what is still owed on its ${kind.side === 'purchase' ? 'bill' : 'invoice'}. That part is kept as credit with the ${kind.side === 'purchase' ? 'supplier' : 'customer'} and shows in the outstanding report. Submit?`
            : kind.key === 'order'
              ? 'The order becomes final. You can still cancel it with a reason.'
              : 'Once submitted it affects stock or accounts. To change it later you must cancel it with a reason (same day for bills and invoices) or issue a note.'
        }
        confirmLabel="Submit"
        isLoading={submitM.isPending}
        onConfirm={() =>
          toSubmit && submitM.mutate(toSubmit.id, { onSettled: () => setToSubmit(null) })
        }
      />
      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title={`Delete draft ${toDelete?.code ?? ''}?`}
        description={
          draftIsInAccounting(kind.key)
            ? 'The draft is removed from accounting and from this list. Its number is not used again, and any quantity it held is given back.'
            : 'The draft is removed from this list. Its number is not used again.'
        }
        confirmLabel="Delete draft"
        destructive
        isLoading={deleteM.isPending}
        onConfirm={() =>
          toDelete && deleteM.mutate(toDelete.id, { onSettled: () => setToDelete(null) })
        }
      />
      {toCancel ? (
        <CancelDialog
          open
          title={`Cancel ${toCancel.code}?`}
          description="Stock and quantities it used are given back. The document stays visible as cancelled."
          isLoading={cancelM.isPending}
          onClose={() => setToCancel(null)}
          onConfirm={(reason) =>
            cancelM.mutate({ id: toCancel.id, reason }, { onSettled: () => setToCancel(null) })
          }
        />
      ) : null}
    </div>
  );
}
