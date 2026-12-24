'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { IconButton } from '@/components/ui/icon-button';
import { Eye, Pencil, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { FilterBar } from '@/components/common/FilterBar';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/tables/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { ImportButton } from '@/features/imports/ImportButton';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { hasPermission } from '@/lib/permissions';
import { useAuthContext } from '@/providers/AuthProvider';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { ApiClientError } from '@/services/api/api-error';
import { useParties, useRetryPartySync, useTogglePartyActive } from '../hooks/useParties';
import { GST_CATEGORY_OPTIONS } from '../schemas/party.schema';
import type { GstCategory, Party, PartyKind } from '../types/party.types';
import { DemoDataButton } from './DemoDataButton';
import { PartyDetailsDrawer } from './PartyDetailsDrawer';
import { PartyFormDrawer } from './PartyFormDrawer';
import { syncProblem } from './SyncProblem';

const COPY: Record<PartyKind, { title: string; description: string; noun: string; empty: string }> =
  {
    customer: {
      title: 'Customers',
      description: 'Buyers you invoice. GST category decides how tax is charged on each sale.',
      noun: 'Customer',
      empty: 'Add your first customer to start raising sales invoices.',
    },
    supplier: {
      title: 'Suppliers',
      description:
        'Vendors you buy from. TDS section, reverse charge and MSME status set the defaults on purchase bills.',
      noun: 'Supplier',
      empty: 'Add your first supplier to start recording purchases.',
    },
  };

const categoryLabel = (c: GstCategory) =>
  GST_CATEGORY_OPTIONS.find((o) => o.value === c)?.label ?? c;

export function PartyModule({ kind }: { kind: PartyKind }) {
  const copy = COPY[kind];
  const { user } = useAuthContext();
  const canEdit = hasPermission(user?.role, 'party:write');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<GstCategory | ''>('');
  const [active, setActive] = useState<'true' | 'false' | ''>('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);

  const debounced = useDebounce(search, 300);
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination();
  const { data, isLoading, error, refetch } = useParties(kind, {
    page,
    pageSize,
    search: debounced,
    gstCategory: category,
    active,
  });
  const toggle = useTogglePartyActive(kind);
  const retry = useRetryPartySync(kind);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (p: Party) => {
    setEditing(p);
    setFormOpen(true);
  };

  const columns: ColumnDef<Party, unknown>[] = [
    {
      accessorKey: 'name',
      header: copy.noun,
      cell: ({ row }) => (
        <div>
          <button
            type="button"
            className="text-left font-medium text-slate-900 hover:underline"
            onClick={() => setDetailsId(row.original.id)}
          >
            {row.original.name}
          </button>
          <p className="font-mono text-[11px] text-slate-500">{row.original.code}</p>
        </div>
      ),
    },
    {
      id: 'gst',
      header: 'GST / PAN',
      cell: ({ row }) => (
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-700">
            {categoryLabel(row.original.gstCategory)}
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            {row.original.gstin ?? '—'}
            {row.original.pan && !row.original.gstin ? row.original.pan : ''}
          </p>
        </div>
      ),
    },
    ...(kind === 'supplier'
      ? ([
          {
            id: 'tax',
            header: 'TDS / RCM / MSME',
            cell: ({ row }) => (
              <div className="flex flex-wrap gap-1">
                {row.original.tdsCategory ? (
                  <Badge variant="default">TDS {row.original.tdsCategory.name}</Badge>
                ) : null}
                {row.original.reverseCharge ? (
                  <Badge variant="warning">Reverse charge</Badge>
                ) : null}
                {row.original.msmeType && row.original.msmeType !== 'NONE' ? (
                  <Badge variant="neutral">MSME {row.original.msmeType.toLowerCase()}</Badge>
                ) : null}
                {!row.original.tdsCategory &&
                !row.original.reverseCharge &&
                (!row.original.msmeType || row.original.msmeType === 'NONE') ? (
                  <span className="text-slate-400">—</span>
                ) : null}
              </div>
            ),
          },
        ] as ColumnDef<Party, unknown>[])
      : ([
          {
            id: 'credit',
            header: () => <div className="text-right">Credit Limit</div>,
            cell: ({ row }) => (
              <div className="text-right">
                {row.original.creditLimit != null ? (
                  <CurrencyDisplay amount={row.original.creditLimit} />
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
            ),
          },
        ] as ColumnDef<Party, unknown>[])),
    {
      id: 'terms',
      header: 'Payment Terms',
      cell: ({ row }) =>
        row.original.paymentTerms ? (
          <span className="text-xs text-slate-700">
            {row.original.paymentTerms.name} · {row.original.paymentTerms.creditDays}d
          </span>
        ) : (
          <span className="text-slate-400">Default</span>
        ),
    },
    {
      accessorKey: 'syncStatus',
      header: 'Status',
      cell: ({ row }) => (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1">
            <StatusBadge status={row.original.syncStatus} />
            {!row.original.isActive ? <StatusBadge status="INACTIVE" /> : null}
          </div>
          {syncProblem(row.original) ? (
            <p className="max-w-xs text-xs text-red-600">{syncProblem(row.original)}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Actions</div>,
      cell: ({ row }) => (
        <div className="flex justify-end gap-1.5">
          {canEdit &&
          (row.original.syncStatus === 'FAILED' || row.original.syncStatus === 'RETRY_REQUIRED') ? (
            <IconButton
              variant="outline"
              size="sm"
              label="Retry sync"
              icon={RefreshCw}
              onClick={() => retry.mutate(row.original.id)}
              disabled={retry.isPending}
            />
          ) : null}
          <IconButton
            variant="outline"
            size="sm"
            label="View addresses, contacts and bank accounts"
            icon={Eye}
            onClick={() => setDetailsId(row.original.id)}
          />
          {canEdit ? (
            <>
              <IconButton
                variant="outline"
                size="sm"
                label="Edit"
                icon={Pencil}
                onClick={() => openEdit(row.original)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={toggle.isPending}
                onClick={() =>
                  toggle.mutate({ id: row.original.id, active: !row.original.isActive })
                }
              >
                {row.original.isActive ? 'Disable' : 'Enable'}
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const apiErr = error instanceof ApiClientError ? error : null;
  const actionErr =
    toggle.error instanceof ApiClientError
      ? toggle.error
      : retry.error instanceof ApiClientError
        ? retry.error
        : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          canEdit ? (
            <>
              <ImportButton kind={kind === 'customer' ? 'customers' : 'suppliers'} />
              <DemoDataButton />
            </>
          ) : null
        }
      />

      <ErrorBanner error={actionErr} />

      <FilterBar
        actions={
          canEdit ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add {copy.noun}
            </Button>
          ) : null
        }
      >
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            resetPage();
          }}
          placeholder="Search code, name, GSTIN or PAN..."
        />
        <Select
          aria-label="Filter by GST category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as GstCategory | '');
            resetPage();
          }}
          className="w-52"
        >
          <option value="">All GST categories</option>
          {GST_CATEGORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          value={active}
          onChange={(e) => {
            setActive(e.target.value as 'true' | 'false' | '');
            resetPage();
          }}
          className="w-36"
        >
          <option value="">All</option>
          <option value="true">Active</option>
          <option value="false">Disabled</option>
        </Select>
      </FilterBar>

      <DataTable
        data={data?.parties ?? []}
        columns={columns}
        isLoading={isLoading}
        error={apiErr ? { message: apiErr.message, correlationId: apiErr.correlationId } : null}
        onRetry={() => void refetch()}
        emptyTitle={`No ${copy.title.toLowerCase()} found`}
        emptyDescription={copy.empty}
        emptyAction={
          canEdit ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add {copy.noun}
            </Button>
          ) : undefined
        }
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

      {formOpen ? (
        <PartyFormDrawer
          key={editing?.id ?? 'new'}
          kind={kind}
          open
          editing={editing}
          onClose={() => setFormOpen(false)}
        />
      ) : null}
      {detailsId ? (
        <PartyDetailsDrawer
          kind={kind}
          partyId={detailsId}
          canEdit={canEdit}
          onClose={() => setDetailsId(null)}
        />
      ) : null}
    </div>
  );
}
