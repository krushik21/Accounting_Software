'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Download, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { ApiClientError } from '@/services/api/api-error';
import {
  useHsnCodes,
  useImportHsnCatalog,
  useSearchHsnCatalog,
  useUpdateHsnCode,
} from '../hooks/useItems';
import type { HsnCode, ItemType } from '../types/items.types';
import { HsnCreateDrawer } from './HsnCreateDrawer';
import { HsnEditDialog } from './HsnEditDialog';
import { HsnRateDrawer } from './HsnRateDrawer';
import { formatRateBand, inr } from './hsnRates';

export { formatRateBand } from './hsnRates';

const COLUMNS_BASE: ColumnDef<HsnCode, unknown>[] = [
  {
    accessorKey: 'code',
    header: 'HSN / SAC',
    cell: ({ row }) => (
      <span className="font-mono text-xs font-semibold text-blue-700">{row.original.code}</span>
    ),
  },
  {
    accessorKey: 'kind',
    header: 'Kind',
    cell: ({ row }) => <span className="text-xs font-medium">{row.original.kind}</span>,
  },
  {
    accessorKey: 'description',
    header: 'Description',
    cell: ({ row }) => (
      <span className="text-sm text-slate-700">{row.original.description || '—'}</span>
    ),
  },
  {
    accessorKey: 'ratesToday',
    header: 'GST Rate (today)',
    cell: ({ row }) => {
      const rows = row.original.ratesToday ?? [];
      return rows.length > 0 ? (
        <div className="space-y-0.5">
          {rows.map((r, i) => (
            <p key={i} className="text-xs font-medium text-slate-800">
              {formatRateBand(r)}
            </p>
          ))}
        </div>
      ) : (
        <span className="text-slate-400">—</span>
      );
    },
  },
  {
    accessorKey: 'isActive',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? 'ACTIVE' : 'INACTIVE'} />,
  },
];

export function HsnTab({ canEdit }: { canEdit: boolean }) {
  const [view, setView] = useState<'configured' | 'catalog'>('configured');
  const [search, setSearch] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogKind, setCatalogKind] = useState<ItemType | ''>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createInitial, setCreateInitial] = useState<
    { code: string; description: string } | undefined
  >();
  const [rateTarget, setRateTarget] = useState<HsnCode | null>(null);
  const [editTarget, setEditTarget] = useState<HsnCode | null>(null);

  const debouncedSearch = useDebounce(search, 300);
  const debouncedCatalogSearch = useDebounce(catalogSearch, 250);
  const {
    pageSize: catalogPageSize,
    page: catalogPage,
    setPage: setCatalogPage,
    setPageSize: setCatalogPageSize,
    resetPage: resetCatalogPage,
  } = usePagination({ initialPageSize: 50 });

  const { data: hsns, isLoading, error, refetch } = useHsnCodes(debouncedSearch);
  const { data: catalogData, isLoading: catalogLoading } = useSearchHsnCatalog(
    {
      search: debouncedCatalogSearch,
      kind: catalogKind,
      page: catalogPage,
      pageSize: catalogPageSize,
    },
    view === 'catalog',
  );
  const catalogMatches = catalogData?.codes ?? [];
  const configuredByCode = useMemo(() => new Map((hsns ?? []).map((h) => [h.code, h])), [hsns]);
  const importMutation = useImportHsnCatalog();
  const toggleMutation = useUpdateHsnCode();

  const openCreateDrawer = (entry?: { code: string; description: string }) => {
    setCreateInitial(entry);
    setCreateOpen(true);
  };

  const columns: ColumnDef<HsnCode, unknown>[] = canEdit
    ? [
        ...COLUMNS_BASE,
        {
          id: 'actions',
          header: () => <div className="text-right">Actions</div>,
          cell: ({ row }) => (
            <div className="flex justify-end gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRateTarget(row.original)}
                disabled={!row.original.isActive}
              >
                Add Rate
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditTarget(row.original)}>
                Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={toggleMutation.isPending}
                onClick={() =>
                  toggleMutation.mutate({
                    id: row.original.id,
                    input: { isActive: !row.original.isActive },
                  })
                }
              >
                {row.original.isActive ? 'Disable' : 'Enable'}
              </Button>
            </div>
          ),
        },
      ]
    : COLUMNS_BASE;

  const apiErr = error instanceof ApiClientError ? error : null;
  const toggleErr = toggleMutation.error instanceof ApiClientError ? toggleMutation.error : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={view === 'configured' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setView('configured')}
        >
          Configured HSN / SAC ({hsns?.length ?? 0})
        </Button>
        <Button
          variant={view === 'catalog' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setView('catalog')}
        >
          Browse GST Catalog{catalogData ? ` (${catalogData.total.toLocaleString('en-IN')})` : ''}
        </Button>
      </div>

      {view === 'configured' && toggleErr ? <ErrorBanner error={toggleErr} /> : null}

      {view === 'configured' ? (
        <>
          <FilterBar
            actions={
              canEdit ? (
                <Button size="sm" onClick={() => openCreateDrawer()}>
                  <Plus className="h-4 w-4" />
                  Add HSN / SAC
                </Button>
              ) : null
            }
          >
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search configured HSN / SAC code or description..."
            />
          </FilterBar>

          <DataTable
            data={hsns ?? []}
            columns={columns}
            isLoading={isLoading}
            error={apiErr ? { message: apiErr.message, correlationId: apiErr.correlationId } : null}
            onRetry={() => void refetch()}
            emptyTitle="No HSN / SAC codes"
            emptyDescription="Import the built-in GST textile catalog or add an HSN/SAC code."
          />
        </>
      ) : (
        <>
          <FilterBar
            actions={
              canEdit ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => importMutation.mutate()}
                  disabled={importMutation.isPending}
                >
                  <Download className="h-4 w-4" />
                  {importMutation.isPending ? 'Importing...' : 'Import GST Catalog'}
                </Button>
              ) : null
            }
          >
            <SearchInput
              value={catalogSearch}
              onChange={(val) => {
                setCatalogSearch(val);
                resetCatalogPage();
              }}
              placeholder="Search 18,000+ GST catalog codes (e.g. 5208, cotton, 9965)..."
            />
            <Select
              aria-label="Filter catalog by Goods or Service"
              value={catalogKind}
              onChange={(e) => {
                setCatalogKind(e.target.value as ItemType | '');
                resetCatalogPage();
              }}
              className="w-52"
            >
              <option value="">All (Goods &amp; Service)</option>
              <option value="GOODS">Goods (HSN)</option>
              <option value="SERVICE">Service (SAC)</option>
            </Select>
          </FilterBar>

          {importMutation.isSuccess ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              GST Catalog synced ({importMutation.data.total} total: {importMutation.data.added}{' '}
              added, {importMutation.data.updated} updated).
            </div>
          ) : null}

          <DataTable
            data={catalogMatches}
            columns={[
              {
                accessorKey: 'code',
                header: 'Code',
                cell: ({ row }) => (
                  <span className="font-mono text-xs font-semibold text-blue-700">
                    {row.original.code}
                  </span>
                ),
              },
              {
                accessorKey: 'kind',
                header: 'Type',
                cell: ({ row }) => (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {row.original.kind}
                  </span>
                ),
              },
              {
                accessorKey: 'description',
                header: 'Description',
                cell: ({ row }) => (
                  <span className="text-sm text-slate-700">{row.original.description}</span>
                ),
              },
              {
                id: 'activate',
                header: () => <div className="text-right">GST Rate / Action</div>,
                cell: ({ row }) => {
                  const configured = configuredByCode.get(row.original.code);
                  if (configured) {
                    const rate = configured.ratesToday?.[0];
                    return (
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="text-xs font-medium text-slate-700">
                          {rate ? `${rate.gstRate}% (${rate.gstTreatment})` : 'Configured'}
                        </span>
                        <StatusBadge status="ACTIVE" label="Configured" />
                      </div>
                    );
                  }
                  if (!row.original.usableOnItems) {
                    return (
                      <div className="flex justify-end">
                        <StatusBadge status="DRAFT" label="Heading (4-digit)" />
                      </div>
                    );
                  }
                  if (!canEdit) return null;
                  return (
                    <div className="flex justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openCreateDrawer(row.original)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Set GST Rate
                      </Button>
                    </div>
                  );
                },
              },
            ]}
            isLoading={catalogLoading}
            emptyTitle="No matching catalog codes"
            emptyDescription="Click Import GST Catalog first or try another search term."
            pagination={
              catalogData
                ? {
                    page: catalogData.page,
                    pageSize: catalogData.pageSize,
                    total: catalogData.total,
                    onPageChange: setCatalogPage,
                    onPageSizeChange: setCatalogPageSize,
                  }
                : undefined
            }
          />
        </>
      )}

      {createOpen ? (
        <HsnCreateDrawer
          key={createInitial?.code ?? 'new'}
          initial={createInitial}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}
      {rateTarget ? (
        <HsnRateDrawer
          key={rateTarget.id}
          target={rateTarget}
          onClose={() => setRateTarget(null)}
        />
      ) : null}
      {editTarget ? (
        <HsnEditDialog
          key={editTarget.id}
          target={editTarget}
          onClose={() => setEditTarget(null)}
        />
      ) : null}
    </div>
  );
}
