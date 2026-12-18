'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertCircle, Download, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type UseFormRegister,
  type FieldErrors,
} from 'react-hook-form';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { allowDigitsOnly } from '@/lib/input-sanitizers';
import { GST_RATE_CUTOFF, gstRatesFor, hsnKindFromCode } from '@/lib/validators/india';
import { ApiClientError } from '@/services/api/api-error';
import {
  useAddHsnRate,
  useCreateHsnCode,
  useHsnCodes,
  useImportHsnCatalog,
  useSearchHsnCatalog,
  useUpdateHsnCode,
} from '../hooks/useItems';
import {
  addRateFormSchema,
  hsnFormSchema,
  type HsnFormValues,
  type HsnRateRowValues,
} from '../schemas/items.schema';
import type { GstRateRow, HsnCode, ItemType, RateRowInput } from '../types/items.types';

const TREATMENTS = ['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'] as const;

const EMPTY_ROW: HsnRateRowValues = {
  validFrom: GST_RATE_CUTOFF,
  minNetRate: '',
  maxNetRate: '',
  gstRate: Number.NaN,
  gstTreatment: '' as 'TAXABLE',
};

/** Textile apparel / footwear GST 2.0 slab: up to ₹2,500 per piece = 5%, above = 18%. */
const APPAREL_PRESET: HsnRateRowValues[] = [
  {
    validFrom: GST_RATE_CUTOFF,
    minNetRate: '0',
    maxNetRate: '2500',
    gstRate: 5,
    gstTreatment: 'TAXABLE',
  },
  {
    validFrom: GST_RATE_CUTOFF,
    minNetRate: '2500.01',
    maxNetRate: '',
    gstRate: 18,
    gstTreatment: 'TAXABLE',
  },
];

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function formatRateBand(r: GstRateRow): string {
  const min = r.minNetRate ?? 0;
  const max = r.maxNetRate ?? null;
  const band =
    min === 0 && max === null
      ? ''
      : max === null
        ? ` · above ${inr(min)}`
        : min === 0
          ? ` · up to ${inr(max)}`
          : ` · ${inr(min)}–${inr(max)}`;
  return `${r.gstRate}% ${r.gstTreatment === 'TAXABLE' ? '' : `(${r.gstTreatment})`}${band}`
    .replace('  ', ' ')
    .trim();
}

function toRateInput(row: HsnRateRowValues): RateRowInput {
  return {
    validFrom: row.validFrom,
    minNetRate: row.minNetRate === '' ? undefined : Number(row.minNetRate),
    maxNetRate: row.maxNetRate === '' ? null : Number(row.maxNetRate),
    gstRate: row.gstRate,
    gstTreatment: row.gstTreatment,
  };
}

function ErrorBanner({ error }: { error: ApiClientError | null }) {
  if (!error) return null;
  const extra = error.details.filter((d) => d.issue !== error.message);
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
    >
      <div className="flex items-start gap-2 font-medium">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error.message}</span>
      </div>
      {extra.length > 0 ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-6">
          {extra.map((d, i) => (
            <li key={i}>{d.issue}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface RateFieldsProps {
  prefix: string;
  index?: number;
  validFrom: string;
  register: UseFormRegister<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  errors?: FieldErrors<HsnRateRowValues>;
}

/** One GST rate row: date, price band, rate and treatment. */
function RateFields({ prefix, validFrom, register, errors }: RateFieldsProps) {
  const id = prefix.replace(/\./g, '-');
  const rates = gstRatesFor(validFrom || GST_RATE_CUTOFF);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField
        label="Applies to bills from"
        htmlFor={`${id}-from`}
        required
        error={errors?.validFrom?.message}
      >
        <Input id={`${id}-from`} type="date" {...register(`${prefix}validFrom`)} />
      </FormField>
      <FormField
        label="GST Treatment"
        htmlFor={`${id}-treat`}
        required
        error={errors?.gstTreatment?.message}
      >
        <Select id={`${id}-treat`} {...register(`${prefix}gstTreatment`)}>
          <option value="">Select treatment</option>
          {TREATMENTS.map((t) => (
            <option key={t} value={t}>
              {t.replace('_', ' ')}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField
        label="GST Rate (%)"
        htmlFor={`${id}-rate`}
        required
        error={errors?.gstRate?.message}
      >
        <Select id={`${id}-rate`} {...register(`${prefix}gstRate`, { valueAsNumber: true })}>
          <option value="">Select rate</option>
          {rates.map((rate) => (
            <option key={rate} value={rate}>
              {rate}%
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="Net rate from (₹)"
          htmlFor={`${id}-min`}
          description="Per stock unit, before GST"
          error={errors?.minNetRate?.message}
        >
          <Input
            id={`${id}-min`}
            inputMode="decimal"
            placeholder="0"
            {...register(`${prefix}minNetRate`)}
          />
        </FormField>
        <FormField
          label="Up to (₹)"
          htmlFor={`${id}-max`}
          description="Blank = no limit"
          error={errors?.maxNetRate?.message}
        >
          <Input
            id={`${id}-max`}
            inputMode="decimal"
            placeholder="No limit"
            {...register(`${prefix}maxNetRate`)}
          />
        </FormField>
      </div>
    </div>
  );
}

function RateRowWatcher({
  control,
  index,
  children,
}: {
  control: Control<HsnFormValues>;
  index: number;
  children: (validFrom: string) => React.ReactNode;
}) {
  const validFrom = useWatch({ control, name: `rates.${index}.validFrom` });
  return <>{children(validFrom)}</>;
}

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
    createOpen || view === 'catalog',
  );
  const catalogMatches = catalogData?.codes ?? [];
  const configuredByCode = useMemo(() => new Map((hsns ?? []).map((h) => [h.code, h])), [hsns]);
  const createMutation = useCreateHsnCode();
  const importMutation = useImportHsnCatalog();
  const updateMutation = useUpdateHsnCode();
  const addRateMutation = useAddHsnRate();
  const [catalogSearchInDrawer, setCatalogSearchInDrawer] = useState('');
  const debouncedDrawerSearch = useDebounce(catalogSearchInDrawer, 250);
  const { data: drawerCatalog } = useSearchHsnCatalog(
    { search: debouncedDrawerSearch, kind: '', page: 1, pageSize: 8 },
    createOpen && debouncedDrawerSearch.trim().length >= 2,
  );

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    watch,
    formState: { errors, isDirty },
  } = useForm<HsnFormValues>({
    resolver: zodResolver(hsnFormSchema),
    defaultValues: { code: '', description: '', rates: [EMPTY_ROW] },
  });
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'rates' });
  const codeValue = watch('code');

  const rateForm = useForm<HsnRateRowValues>({
    resolver: zodResolver(addRateFormSchema),
    defaultValues: EMPTY_ROW,
  });
  const rateValidFrom = rateForm.watch('validFrom');

  const editForm = useForm<{ description: string }>({ defaultValues: { description: '' } });

  const openCreate = (entry?: { code: string; description: string }) => {
    createMutation.reset();
    setCatalogSearchInDrawer('');
    reset({
      code: entry?.code ?? '',
      description: entry?.description.slice(0, 300) ?? '',
      rates: [EMPTY_ROW],
    });
    setCreateOpen(true);
  };

  const onCreate = (values: HsnFormValues) => {
    createMutation.mutate(
      {
        code: values.code,
        description: values.description?.trim() || undefined,
        rates: values.rates.map(toRateInput),
      },
      { onSuccess: () => setCreateOpen(false) },
    );
  };

  const openAddRate = (h: HsnCode) => {
    addRateMutation.reset();
    rateForm.reset(EMPTY_ROW);
    setRateTarget(h);
  };

  const onAddRate = (values: HsnRateRowValues) => {
    if (!rateTarget) return;
    addRateMutation.mutate(
      { id: rateTarget.id, input: toRateInput(values) },
      { onSuccess: () => setRateTarget(null) },
    );
  };

  const openEdit = (h: HsnCode) => {
    updateMutation.reset();
    editForm.reset({ description: h.description ?? '' });
    setEditTarget(h);
  };

  const onEdit = (values: { description: string }) => {
    if (!editTarget) return;
    const description = values.description.trim();
    if (description.length < 2 || description.length > 300 || /[<>"\\]/.test(description)) {
      editForm.setError('description', {
        message: 'Description must be 2–300 characters without < > " \\',
      });
      return;
    }
    updateMutation.mutate(
      { id: editTarget.id, input: { description } },
      { onSuccess: () => setEditTarget(null) },
    );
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
                onClick={() => openAddRate(row.original)}
                disabled={!row.original.isActive}
              >
                Add Rate
              </Button>
              <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
                Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={updateMutation.isPending}
                onClick={() =>
                  updateMutation.mutate({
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
  const toggleErr = updateMutation.error instanceof ApiClientError ? updateMutation.error : null;
  const createErr = createMutation.error instanceof ApiClientError ? createMutation.error : null;
  const addRateErr = addRateMutation.error instanceof ApiClientError ? addRateMutation.error : null;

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

      {view === 'configured' && toggleErr && !editTarget ? <ErrorBanner error={toggleErr} /> : null}

      {view === 'configured' ? (
        <>
          <FilterBar
            actions={
              canEdit ? (
                <Button size="sm" onClick={() => openCreate()}>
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
                      <Button variant="outline" size="sm" onClick={() => openCreate(row.original)}>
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

      <Drawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        isDirty={isDirty}
        size="xl"
        title="Add HSN / SAC Code"
        description="Set the GST rate. Garments and footwear need a price band (up to ₹2,500 = 5%, above = 18%)."
      >
        <DrawerForm
          onSubmit={handleSubmit(onCreate)}
          body={
            <>
              <ErrorBanner error={createErr} />
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-xs font-medium text-slate-700">
                  Search imported GST catalog (6 or 8 digit usable codes)
                </p>
                <Input
                  value={catalogSearchInDrawer}
                  onChange={(e) => setCatalogSearchInDrawer(e.target.value)}
                  placeholder="Search e.g. 51061010, 5208, cotton, 9965..."
                  className="h-8 text-xs"
                />
                {(drawerCatalog?.codes ?? []).filter((e) => e.usableOnItems).length > 0 ? (
                  <div className="max-h-32 space-y-1 overflow-y-auto pt-1">
                    {(drawerCatalog?.codes ?? [])
                      .filter((e) => e.usableOnItems)
                      .map((entry) => (
                        <button
                          key={entry.code}
                          type="button"
                          onClick={() => {
                            setValue('code', entry.code, {
                              shouldValidate: true,
                              shouldDirty: true,
                            });
                            setValue('description', entry.description.slice(0, 300), {
                              shouldDirty: true,
                            });
                          }}
                          className="flex w-full items-start gap-2 rounded px-2 py-1 text-left text-xs hover:bg-blue-50"
                        >
                          <span className="font-mono font-semibold text-blue-700">
                            {entry.code}
                          </span>
                          <span className="truncate text-slate-600">{entry.description}</span>
                        </button>
                      ))}
                  </div>
                ) : null}
              </div>

              <FormField
                label="HSN / SAC Code"
                htmlFor="hsn-code"
                required
                description={
                  codeValue.length >= 2
                    ? hsnKindFromCode(codeValue) === 'SERVICE'
                      ? 'SAC – Service (codes starting 99)'
                      : 'HSN – Goods'
                    : '6 or 8 digits. Services (SAC) start with 99'
                }
                error={errors.code?.message}
              >
                <Input
                  id="hsn-code"
                  placeholder="620520"
                  maxLength={8}
                  inputMode="numeric"
                  className="font-mono"
                  onInput={allowDigitsOnly}
                  {...register('code')}
                />
              </FormField>

              <FormField label="Description" htmlFor="hsn-desc" error={errors.description?.message}>
                <Input
                  id="hsn-desc"
                  placeholder="Men's or boys' shirts of cotton"
                  {...register('description')}
                />
              </FormField>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">GST rates</p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => replace(APPAREL_PRESET)}
                    >
                      Apparel preset (5% / 18%)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => append(EMPTY_ROW)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add row
                    </Button>
                  </div>
                </div>
                {(errors.rates?.root?.message ?? errors.rates?.message) ? (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {errors.rates?.root?.message ?? errors.rates?.message}
                  </p>
                ) : null}
                {fields.map((field, index) => (
                  <div key={field.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Row {index + 1}</span>
                      {fields.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Remove row ${index + 1}`}
                          onClick={() => remove(index)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                    <RateRowWatcher control={control} index={index}>
                      {(validFrom) => (
                        <RateFields
                          prefix={`rates.${index}.`}
                          validFrom={validFrom}
                          register={register}
                          errors={errors.rates?.[index]}
                        />
                      )}
                    </RateRowWatcher>
                  </div>
                ))}
              </div>
            </>
          }
          footer={
            <FormActions
              onCancel={() => setCreateOpen(false)}
              submitLabel="Create HSN / SAC"
              isSubmitting={createMutation.isPending}
            />
          }
        />
      </Drawer>

      <Drawer
        open={Boolean(rateTarget)}
        onClose={() => setRateTarget(null)}
        isDirty={rateForm.formState.isDirty}
        size="md"
        title={`Add GST rate – ${rateTarget?.code ?? ''}`}
        description="Every item using this code is re-sent to accounting with the new rate."
      >
        <DrawerForm
          onSubmit={rateForm.handleSubmit(onAddRate)}
          body={
            <>
              <ErrorBanner error={addRateErr} />
              <RateFields
                prefix=""
                validFrom={rateValidFrom}
                register={rateForm.register}
                errors={rateForm.formState.errors}
              />
            </>
          }
          footer={
            <FormActions
              onCancel={() => setRateTarget(null)}
              submitLabel="Add Rate"
              isSubmitting={addRateMutation.isPending}
            />
          }
        />
      </Drawer>

      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        isDirty={editForm.formState.isDirty}
        title={`Edit ${editTarget?.code ?? ''}`}
        description="The code itself cannot be changed."
      >
        <form onSubmit={editForm.handleSubmit(onEdit)} className="space-y-4" noValidate>
          <ErrorBanner
            error={updateMutation.error instanceof ApiClientError ? updateMutation.error : null}
          />
          <FormField
            label="Description"
            htmlFor="hsn-edit-desc"
            error={editForm.formState.errors.description?.message}
          >
            <Input id="hsn-edit-desc" {...editForm.register('description')} />
          </FormField>
          <FormActions
            onCancel={() => setEditTarget(null)}
            submitLabel="Save"
            isSubmitting={updateMutation.isPending}
          />
        </form>
      </Dialog>
    </div>
  );
}
