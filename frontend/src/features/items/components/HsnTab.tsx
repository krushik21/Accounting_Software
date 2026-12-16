'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertCircle, Download, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCreateHsnCode,
  useHsnCodes,
  useImportHsnCatalog,
  useSearchHsnCatalog,
} from '../hooks/useItems';
import {
  GST_RATE_OPTIONS,
  hsnFormSchema,
  type HsnFormValues,
} from '../schemas/items.schema';
import type { HsnCode, ItemType } from '../types/items.types';

const COLUMNS: ColumnDef<HsnCode, unknown>[] = [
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
    header: 'GST Rate',
    cell: ({ row }) => {
      const r = row.original.ratesToday?.[0];
      return r ? (
        <span className="font-medium text-slate-900">
          {r.gstRate}% ({r.gstTreatment})
        </span>
      ) : (
        <span className="text-slate-400">—</span>
      );
    },
  },
  {
    accessorKey: 'isActive',
    header: 'Status',
    cell: ({ row }) => (
      <StatusBadge status={row.original.isActive ? 'ACTIVE' : 'INACTIVE'} />
    ),
  },
];

export function HsnTab({ canEdit }: { canEdit: boolean }) {
  const [view, setView] = useState<'configured' | 'catalog'>('configured');
  const [search, setSearch] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogKind, setCatalogKind] = useState<ItemType | ''>('');
  const [modalOpen, setModalOpen] = useState(false);

  const debouncedSearch = useDebounce(search, 300);
  const debouncedCatalogSearch = useDebounce(catalogSearch, 250);
  const {
    page: catalogPage,
    pageSize: catalogPageSize,
    setPage: setCatalogPage,
    setPageSize: setCatalogPageSize,
    resetPage: resetCatalogPage,
  } = usePagination({ initialPageSize: 50 });

  const { data: hsns, isLoading, error, refetch } = useHsnCodes(debouncedSearch);
  const {
    data: catalogData,
    isLoading: catalogLoading,
  } = useSearchHsnCatalog(
    {
      search: debouncedCatalogSearch,
      kind: catalogKind,
      page: catalogPage,
      pageSize: catalogPageSize,
    },
    modalOpen || view === 'catalog',
  );
  const catalogMatches = catalogData?.codes ?? [];
  const configuredByCode = useMemo(
    () => new Map((hsns ?? []).map((h) => [h.code, h])),
    [hsns],
  );
  const createMutation = useCreateHsnCode();
  const importMutation = useImportHsnCatalog();

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<HsnFormValues>({
    resolver: zodResolver(hsnFormSchema),
    defaultValues: {
      code: '',
      description: '',
      kind: 'GOODS',
      gstRate: 5,
      gstTreatment: 'TAXABLE',
      validFrom: '2025-09-22',
    },
  });

  const openModal = () => {
    createMutation.reset();
    reset({
      code: '',
      description: '',
      kind: 'GOODS',
      gstRate: 5,
      gstTreatment: 'TAXABLE',
      validFrom: '2025-09-22',
    });
    setModalOpen(true);
  };

  const openModalWithCatalogEntry = (entry: { code: string; description: string }) => {
    createMutation.reset();
    reset({
      code: entry.code,
      description: entry.description,
      kind: entry.code.startsWith('99') ? 'SERVICE' : 'GOODS',
      gstRate: 5,
      gstTreatment: 'TAXABLE',
      validFrom: '2025-09-22',
    });
    setModalOpen(true);
  };

  const onSubmit = (values: HsnFormValues) => {
    createMutation.mutate(
      {
        code: values.code,
        description: values.description?.trim() || undefined,
        kind: values.kind,
        rates: [
          {
            validFrom: values.validFrom,
            gstRate: values.gstRate,
            gstTreatment: values.gstTreatment,
          },
        ],
      },
      { onSuccess: () => setModalOpen(false) },
    );
  };

  const apiErr = error instanceof ApiClientError ? error : null;
  const modalErr = createMutation.error instanceof ApiClientError ? createMutation.error : null;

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

      {view === 'configured' ? (
        <>
          <FilterBar
            actions={
              canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => importMutation.mutate()}
                    disabled={importMutation.isPending}
                  >
                    <Download className="h-4 w-4" />
                    {importMutation.isPending ? 'Importing...' : 'Import GST Catalog'}
                  </Button>
                  <Button size="sm" onClick={openModal}>
                    <Plus className="h-4 w-4" />
                    Add HSN / SAC
                  </Button>
                </div>
              ) : null
            }
          >
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search configured HSN / SAC code or description..."
            />
          </FilterBar>

          {importMutation.isSuccess ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              GST Catalog synced ({importMutation.data.total} total: {importMutation.data.added}{' '}
              added, {importMutation.data.updated} updated). Switch to{' '}
              <button
                type="button"
                onClick={() => setView('catalog')}
                className="font-semibold underline"
              >
                Browse GST Catalog
              </button>{' '}
              to search all imported codes and assign GST rates.
            </div>
          ) : null}

          <DataTable
            data={hsns ?? []}
            columns={COLUMNS}
            isLoading={isLoading}
            error={
              apiErr ? { message: apiErr.message, correlationId: apiErr.correlationId } : null
            }
            onRetry={() => void refetch()}
            emptyTitle="No HSN / SAC codes"
            emptyDescription="Import the built-in GST textile catalog or add an HSN/SAC code."
          />
        </>
      ) : (
        <>
          <FilterBar>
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
                        onClick={() => openModalWithCatalogEntry(row.original)}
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

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add HSN / SAC Code"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {modalErr ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <div className="flex items-start gap-2 font-medium">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{modalErr.message}</span>
              </div>
              {modalErr.details.length > 0 ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-6">
                  {modalErr.details.map((d, i) => (
                    <li key={i}>{d.issue}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-700">
              Search Imported GST Catalog (6 or 8 digit usable codes)
            </p>
            <Input
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search e.g. 51061010, 5208, cotton, 9965..."
              className="h-8 text-xs"
            />
            {catalogMatches.filter((e) => e.usableOnItems).length > 0 ? (
              <div className="max-h-28 space-y-1 overflow-y-auto pt-1">
                {catalogMatches
                  .filter((entry) => entry.usableOnItems)
                  .map((entry) => (
                  <button
                    key={entry.code}
                    type="button"
                    onClick={() => {
                      setValue('code', entry.code, { shouldValidate: true });
                      setValue('description', entry.description);
                      setValue('kind', entry.code.startsWith('99') ? 'SERVICE' : 'GOODS');
                    }}
                    className="flex w-full items-start gap-2 rounded px-2 py-1 text-left text-xs hover:bg-blue-50"
                  >
                    <span className="font-mono font-semibold text-blue-700">{entry.code}</span>
                    <span className="truncate text-slate-600">{entry.description}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="HSN / SAC Code" htmlFor="hsn-code" required error={errors.code?.message}>
              <Input id="hsn-code" placeholder="620520" className="font-mono" {...register('code')} />
            </FormField>

            <FormField label="Kind" htmlFor="hsn-kind" required error={errors.kind?.message}>
              <Select id="hsn-kind" {...register('kind')}>
                <option value="GOODS">GOODS (HSN)</option>
                <option value="SERVICE">SERVICE (SAC)</option>
              </Select>
            </FormField>
          </div>

          <FormField
            label="Description"
            htmlFor="hsn-desc"
            error={errors.description?.message}
          >
            <Input id="hsn-desc" placeholder="Cotton shirts / Job work" {...register('description')} />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="GST Rate (%)" htmlFor="hsn-rate" required error={errors.gstRate?.message}>
              <Select id="hsn-rate" {...register('gstRate', { valueAsNumber: true })}>
                {GST_RATE_OPTIONS.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}%
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Treatment"
              htmlFor="hsn-treat"
              required
              error={errors.gstTreatment?.message}
            >
              <Select id="hsn-treat" {...register('gstTreatment')}>
                <option value="TAXABLE">TAXABLE</option>
                <option value="NIL_RATED">NIL_RATED</option>
                <option value="EXEMPT">EXEMPT</option>
                <option value="NON_GST">NON_GST</option>
              </Select>
            </FormField>

            <FormField
              label="Valid From"
              htmlFor="hsn-valid"
              required
              error={errors.validFrom?.message}
            >
              <Input id="hsn-valid" type="date" {...register('validFrom')} />
            </FormField>
          </div>

          <FormActions
            onCancel={() => setModalOpen(false)}
            submitLabel="Create HSN / SAC"
            isSubmitting={createMutation.isPending}
          />
        </form>
      </Dialog>
    </div>
  );
}
