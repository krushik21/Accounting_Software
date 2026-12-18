'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertCircle, ChevronDown, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { allowAlphanumericUpperOnly } from '@/lib/input-sanitizers';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCreateItem,
  useHsnCodes,
  useItemAttributes,
  useItems,
  useRetryItemSync,
  useToggleItemStatus,
  useUpdateItem,
} from '../hooks/useItems';
import { itemFormSchema, type ItemFormValues } from '../schemas/items.schema';
import { formatRateBand } from './HsnTab';
import type { Item, ItemType, ItemUnitInput } from '../types/items.types';

export function ItemsTab({ canEdit }: { canEdit: boolean }) {
  const [search, setSearch] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState<ItemType | ''>('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const groupMenuRef = useRef<HTMLDivElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const editingRef = useRef<Item | null>(null);
  useEffect(() => {
    editingRef.current = editing;
  }, [editing]);

  useEffect(() => {
    if (!groupMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (groupMenuRef.current && !groupMenuRef.current.contains(event.target as Node)) {
        setGroupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [groupMenuOpen]);

  const debouncedSearch = useDebounce(search, 300);
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination();

  const { data, isLoading, error, refetch } = useItems({
    page,
    pageSize,
    search: debouncedSearch,
    itemType: itemTypeFilter,
    itemGroupIds: selectedGroupIds.length > 0 ? selectedGroupIds : undefined,
  });

  const { data: itemGroups } = useMasterList('ITEM_GROUP');
  const { data: uoms } = useMasterList('UOM');
  const { data: hsnCodes } = useHsnCodes();

  const createMutation = useCreateItem();
  const updateMutation = useUpdateItem();
  const toggleMutation = useToggleItemStatus();
  const retryMutation = useRetryItemSync();

  const BLANK: ItemFormValues = {
    itemCode: '',
    itemName: '',
    description: '',
    itemType: '' as ItemType,
    itemGroupId: '',
    stockUomId: '',
    hsnCodeId: '',
    canBuy: true,
    itcBlocked: false,
    canSell: true,
    standardSellingRate: '',
    standardBuyingRate: '',
    trackLots: false,
    hasVariants: false,
    attributeIds: [],
    units: [],
  };

  const {
    register,
    handleSubmit,
    watch,
    reset,
    control,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ItemFormValues>({
    // react-hook-form drops DISABLED controls from the submitted values; locked fields of an
    // item already used in transactions are therefore filled back in from the saved item.
    resolver: (values, context, options) => {
      const e = editingRef.current;
      const locked: Partial<ItemFormValues> = e
        ? {
            ...(e.isUsed
              ? { itemType: e.itemType, stockUomId: e.stockUom.id, trackLots: e.trackLots }
              : {}),
            ...(e.isUsed || e.variantCount > 0 ? { hasVariants: e.hasVariants } : {}),
            itemCode: e.itemCode,
          }
        : {};
      const defined = Object.fromEntries(
        Object.entries(values).filter(([, v]) => v !== undefined),
      ) as ItemFormValues;
      return zodResolver(itemFormSchema)({ ...locked, ...defined }, context, options);
    },
    defaultValues: BLANK,
  });
  const {
    fields: unitFields,
    append: appendUnit,
    remove: removeUnit,
  } = useFieldArray({ control, name: 'units' });

  const { data: attributes } = useItemAttributes();

  // eslint-disable-next-line react-hooks/incompatible-library
  const selectedItemType = watch('itemType');
  const selectedHsnId = watch('hsnCodeId');
  const hasVariants = watch('hasVariants');
  const attributeIds = watch('attributeIds');
  const stockUomId = watch('stockUomId');
  const sellingRate = watch('standardSellingRate');
  const buyingRate = watch('standardBuyingRate');

  const activeGroups = (itemGroups ?? []).filter((g) => g.isActive);
  const activeUoms = (uoms ?? []).filter((u) => u.isActive);
  const activeAttributes = (attributes ?? []).filter((a) => a.isActive);
  const matchingHsns = (hsnCodes ?? []).filter((h) => h.isActive && h.kind === selectedItemType);
  const selectedHsn = matchingHsns.find((h) => h.id === selectedHsnId);

  const typeLocked = Boolean(editing?.isUsed);
  // Variant options can change only on a main item that has no variant yet.
  const attributesLocked = Boolean(editing && (editing.isUsed || editing.variantCount > 0));
  const isVariantItem = editing?.kind === 'VARIANT';
  const lowMargin =
    sellingRate !== '' &&
    buyingRate !== '' &&
    sellingRate !== undefined &&
    buyingRate !== undefined &&
    Number(sellingRate) < Number(buyingRate);

  const openCreate = () => {
    setEditing(null);
    createMutation.reset();
    updateMutation.reset();
    reset(BLANK);
    setModalOpen(true);
  };

  const openEdit = (item: Item) => {
    setEditing(item);
    createMutation.reset();
    updateMutation.reset();
    reset({
      itemCode: item.itemCode,
      itemName: item.itemName,
      description: item.description ?? '',
      itemType: item.itemType,
      itemGroupId: item.itemGroup.id,
      stockUomId: item.stockUom?.id ?? '',
      hsnCodeId: item.hsnCode.id,
      canBuy: item.canBuy,
      itcBlocked: item.itcBlocked,
      canSell: item.canSell,
      standardSellingRate:
        item.standardSellingRate !== null ? String(item.standardSellingRate) : '',
      standardBuyingRate: item.standardBuyingRate !== null ? String(item.standardBuyingRate) : '',
      trackLots: item.trackLots,
      hasVariants: item.hasVariants,
      attributeIds: item.hasVariants ? item.attributes.map((a) => a.attributeId) : [],
      units: item.units
        .filter((u) => u.uomId !== item.stockUom.id)
        .map((u) => ({
          uomId: u.uomId,
          conversionFactor: u.conversionFactor !== null ? String(u.conversionFactor) : '',
          isVariable: u.isVariable,
        })),
    });
    setModalOpen(true);
  };

  const onSubmit = (values: ItemFormValues) => {
    const sellingRateNum = values.standardSellingRate?.trim()
      ? Number(values.standardSellingRate)
      : null;
    const buyingRateNum = values.standardBuyingRate?.trim()
      ? Number(values.standardBuyingRate)
      : null;
    const isGoods = values.itemType === 'GOODS';
    const units: ItemUnitInput[] = isGoods
      ? values.units.map((u) => ({
          uomId: u.uomId,
          conversionFactor:
            u.isVariable || u.conversionFactor === '' ? undefined : Number(u.conversionFactor),
          isVariable: u.isVariable,
        }))
      : [];

    if (editing) {
      updateMutation.mutate(
        {
          id: editing.id,
          input: {
            itemName: values.itemName,
            description: values.description?.trim() || undefined,
            itemGroupId: values.itemGroupId,
            hsnCodeId: values.hsnCodeId,
            canBuy: values.canBuy,
            itcBlocked: values.itcBlocked,
            canSell: values.canSell,
            standardSellingRate: sellingRateNum,
            standardBuyingRate: buyingRateNum,
            ...(isVariantItem ? {} : { units }),
            ...(editing.isUsed
              ? {}
              : {
                  itemType: values.itemType,
                  stockUomId: isGoods ? values.stockUomId : undefined,
                  trackLots: isGoods ? values.trackLots : false,
                }),
            ...(!attributesLocked && values.hasVariants
              ? { attributeIds: values.attributeIds }
              : {}),
          },
        },
        { onSuccess: () => setModalOpen(false) },
      );
      return;
    }

    createMutation.mutate(
      {
        itemCode: values.itemCode.trim() || undefined,
        itemName: values.itemName,
        description: values.description?.trim() || undefined,
        itemType: values.itemType,
        itemGroupId: values.itemGroupId,
        stockUomId: isGoods ? values.stockUomId : undefined,
        hsnCodeId: values.hsnCodeId,
        canBuy: values.canBuy,
        itcBlocked: values.itcBlocked,
        canSell: values.canSell,
        standardSellingRate: sellingRateNum,
        standardBuyingRate: buyingRateNum,
        trackLots: isGoods ? values.trackLots : false,
        attributeIds: values.hasVariants ? values.attributeIds : undefined,
        units: units.length ? units : undefined,
      },
      { onSuccess: () => setModalOpen(false) },
    );
  };

  const columns: ColumnDef<Item, unknown>[] = [
    {
      accessorKey: 'itemName',
      header: 'Item',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.itemName}</p>
          <p className="font-mono text-[11px] text-slate-500">
            {row.original.itemCode}
            {row.original.kind === 'MAIN'
              ? ` · main item, ${row.original.variantCount} variants`
              : ''}
            {row.original.kind === 'VARIANT' ? ' · variant' : ''}
          </p>
          <p className="text-xs text-slate-500">
            {row.original.itemGroup.name} · {row.original.itemType}
            {row.original.stockUom ? ` · ${row.original.stockUom.name}` : ''}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'hsnCode',
      header: 'HSN / SAC',
      cell: ({ row }) => (
        <span className="font-mono text-xs font-medium text-slate-800">
          {row.original.hsnCode.code}
        </span>
      ),
    },
    {
      id: 'gstRate',
      header: 'GST Rate',
      cell: ({ row }) => {
        const rows = row.original.gstToday;
        return rows.length > 0 ? (
          <div className="space-y-0.5">
            {rows.map((r, i) => (
              <p key={i} className="text-xs font-medium text-slate-700">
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
      accessorKey: 'standardBuyingRate',
      header: () => <div className="text-right">Buy Rate</div>,
      cell: ({ row }) => (
        <div className="text-right">
          {row.original.standardBuyingRate !== null ? (
            <CurrencyDisplay amount={row.original.standardBuyingRate} />
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'standardSellingRate',
      header: () => <div className="text-right">Sell Rate</div>,
      cell: ({ row }) => (
        <div className="text-right">
          {row.original.standardSellingRate !== null ? (
            <CurrencyDisplay amount={row.original.standardSellingRate} />
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'syncStatus',
      header: 'Status',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge status={row.original.syncStatus} />
          {!row.original.isActive ? <StatusBadge status="INACTIVE" /> : null}
        </div>
      ),
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Actions</div>,
      cell: ({ row }) =>
        canEdit ? (
          <div className="flex justify-end gap-1.5">
            {row.original.syncStatus === 'FAILED' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => retryMutation.mutate(row.original.id)}
                disabled={retryMutation.isPending}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                toggleMutation.mutate({
                  id: row.original.id,
                  isActive: row.original.isActive,
                })
              }
              disabled={toggleMutation.isPending}
            >
              {row.original.isActive ? 'Disable' : 'Enable'}
            </Button>
          </div>
        ) : null,
    },
  ];

  const modalError =
    createMutation.error instanceof ApiClientError
      ? createMutation.error
      : updateMutation.error instanceof ApiClientError
        ? updateMutation.error
        : null;

  const apiErr = error instanceof ApiClientError ? error : null;

  return (
    <div className="space-y-4">
      <FilterBar
        actions={
          canEdit ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add Item
            </Button>
          ) : null
        }
      >
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search code or item name..."
        />
        <Select
          aria-label="Filter by type"
          value={itemTypeFilter}
          onChange={(e) => {
            setItemTypeFilter(e.target.value as ItemType | '');
            resetPage();
          }}
          className="w-36"
        >
          <option value="">All Types</option>
          <option value="GOODS">Goods</option>
          <option value="SERVICE">Service</option>
        </Select>
        <div className="relative" ref={groupMenuRef}>
          <button
            type="button"
            onClick={() => setGroupMenuOpen((prev) => !prev)}
            className="flex h-9 min-w-44 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
          >
            <span className="truncate">
              {selectedGroupIds.length === 0
                ? 'All Groups'
                : selectedGroupIds.length === 1
                  ? (activeGroups.find((g) => g.id === selectedGroupIds[0])?.name ?? '1 Group')
                  : `${selectedGroupIds.length} Groups`}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          {groupMenuOpen ? (
            <div className="absolute left-0 z-30 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              <div className="mb-1 flex items-center justify-between border-b border-slate-100 px-2 pb-1.5">
                <span className="text-xs font-semibold text-slate-500">Select Item Groups</span>
                {selectedGroupIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroupIds([]);
                      resetPage();
                    }}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                {activeGroups.map((g) => {
                  const checked = selectedGroupIds.includes(g.id);
                  return (
                    <label
                      key={g.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-blue-50/60"
                    >
                      <Checkbox
                        checked={checked}
                        onChange={() => {
                          setSelectedGroupIds((prev) =>
                            checked ? prev.filter((id) => id !== g.id) : [...prev, g.id],
                          );
                          resetPage();
                        }}
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </FilterBar>

      <DataTable
        data={data?.items ?? []}
        columns={columns}
        isLoading={isLoading}
        error={apiErr ? { message: apiErr.message, correlationId: apiErr.correlationId } : null}
        onRetry={() => void refetch()}
        emptyTitle="No items found"
        emptyDescription="Create your first fabric, yarn, garment, or service item."
        emptyAction={
          canEdit ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add Item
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

      <Drawer
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        isDirty={isDirty}
        size="xl"
        title={editing ? `Edit ${editing.itemName}` : 'Create Item'}
        description={
          editing?.isUsed
            ? 'This item is used in transactions, so its type, unit and lot tracking are locked.'
            : undefined
        }
      >
        <DrawerForm
          onSubmit={handleSubmit(onSubmit)}
          body={
            <>
              {modalError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{modalError.message}</span>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-3">
                <FormField
                  label="Item Code"
                  htmlFor="itemCode"
                  description={editing ? 'Cannot be changed' : 'Blank = auto (ITEM-0001)'}
                  error={errors.itemCode?.message}
                >
                  <Input
                    id="itemCode"
                    placeholder="SHIRT-CTN"
                    maxLength={40}
                    className="font-mono uppercase"
                    readOnly={Boolean(editing)}
                    onInput={(e) => {
                      allowAlphanumericUpperOnly(e);
                    }}
                    {...register('itemCode')}
                  />
                </FormField>
                <FormField
                  label="Item Name"
                  htmlFor="itemName"
                  required
                  error={errors.itemName?.message}
                  className="sm:col-span-2"
                >
                  <Input id="itemName" placeholder="40s Cotton Yarn" {...register('itemName')} />
                </FormField>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <FormField
                  label="Type"
                  htmlFor="itemType"
                  required
                  error={errors.itemType?.message}
                >
                  <Select
                    id="itemType"
                    disabled={typeLocked}
                    {...register('itemType', {
                      onChange: () => {
                        setValue('hsnCodeId', '', { shouldDirty: true });
                        setValue('stockUomId', '');
                        setValue('trackLots', false);
                        setValue('hasVariants', false);
                        setValue('attributeIds', []);
                      },
                    })}
                  >
                    <option value="">Select type</option>
                    <option value="GOODS">Goods</option>
                    <option value="SERVICE">Service</option>
                  </Select>
                </FormField>

                <FormField
                  label="Item Group"
                  htmlFor="itemGroupId"
                  required
                  error={errors.itemGroupId?.message}
                >
                  <Select id="itemGroupId" {...register('itemGroupId')}>
                    <option value="">Select group</option>
                    {activeGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField
                  label="Stock UOM"
                  htmlFor="stockUomId"
                  required={selectedItemType === 'GOODS'}
                  error={errors.stockUomId?.message}
                >
                  <Select
                    id="stockUomId"
                    disabled={selectedItemType === 'SERVICE' || typeLocked}
                    {...register('stockUomId')}
                  >
                    <option value="">
                      {selectedItemType === 'SERVICE' ? 'Nos (Auto)' : 'Select UOM'}
                    </option>
                    {activeUoms.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <FormField
                label={selectedItemType === 'SERVICE' ? 'SAC Code' : 'HSN Code'}
                htmlFor="hsnCodeId"
                required
                description={
                  selectedHsn
                    ? `GST today: ${
                        (selectedHsn.ratesToday ?? []).map(formatRateBand).join('  |  ') ||
                        'no rate set — add one in HSN / SAC'
                      }`
                    : selectedItemType
                      ? 'Only active codes of the matching kind are listed'
                      : 'Select the item type first'
                }
                error={errors.hsnCodeId?.message}
              >
                <Select id="hsnCodeId" disabled={!selectedItemType} {...register('hsnCodeId')}>
                  <option value="">Select code</option>
                  {matchingHsns.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.code}
                      {h.description ? ` – ${h.description.slice(0, 60)}` : ''}
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  label="Buying Rate (₹, before GST)"
                  htmlFor="standardBuyingRate"
                  error={errors.standardBuyingRate?.message}
                >
                  <Input
                    id="standardBuyingRate"
                    inputMode="decimal"
                    placeholder="0.00"
                    {...register('standardBuyingRate')}
                  />
                </FormField>
                <FormField
                  label="Selling Rate (₹, before GST)"
                  htmlFor="standardSellingRate"
                  description={lowMargin ? undefined : 'Used to pick the GST price band'}
                  error={
                    errors.standardSellingRate?.message ??
                    (lowMargin
                      ? 'Selling rate is below buying rate — you will sell at a loss'
                      : undefined)
                  }
                >
                  <Input
                    id="standardSellingRate"
                    inputMode="decimal"
                    placeholder="0.00"
                    {...register('standardSellingRate')}
                  />
                </FormField>
              </div>

              <FormField
                label="Description"
                htmlFor="description"
                error={errors.description?.message}
              >
                <Textarea
                  id="description"
                  placeholder="Optional item specifications (composition, GSM, width…)"
                  {...register('description')}
                />
              </FormField>

              <div className="flex flex-wrap gap-5 pt-1 text-sm text-slate-700">
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox {...register('canBuy')} />
                  <span>Can Buy</span>
                </label>
                <label
                  className="flex cursor-pointer items-center gap-2"
                  title="Section 17(5): GST paid on purchases of this item cannot be claimed as input tax credit (e.g. food, club fees, motor cars, personal use)"
                >
                  <Checkbox {...register('itcBlocked')} />
                  <span>Input tax credit blocked</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox {...register('canSell')} />
                  <span>Can Sell</span>
                </label>
                {selectedItemType === 'GOODS' ? (
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox disabled={typeLocked} {...register('trackLots')} />
                    <span>Track Lots / Rolls</span>
                  </label>
                ) : null}
              </div>
              {errors.canSell?.message ? (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {errors.canSell.message}
                </p>
              ) : null}

              {selectedItemType === 'GOODS' && !isVariantItem ? (
                <section className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">
                        Extra buying / selling units
                      </p>
                      <p className="text-xs text-slate-500">
                        e.g. 1 Roll = 40 Meter. Mark &quot;variable&quot; when the quantity differs
                        per roll.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={unitFields.length >= 10}
                      onClick={() =>
                        appendUnit({ uomId: '', conversionFactor: '', isVariable: false })
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add unit
                    </Button>
                  </div>
                  {unitFields.map((f, i) => (
                    <div
                      key={f.id}
                      className="grid grid-cols-[1fr_8rem_auto_auto] items-start gap-2"
                    >
                      <FormField
                        label=""
                        htmlFor={`unit-${i}`}
                        error={errors.units?.[i]?.uomId?.message}
                      >
                        <Select
                          id={`unit-${i}`}
                          aria-label={`Unit ${i + 1}`}
                          {...register(`units.${i}.uomId`)}
                        >
                          <option value="">Select unit</option>
                          {activeUoms
                            .filter((u) => u.id !== stockUomId)
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                        </Select>
                      </FormField>
                      <FormField
                        label=""
                        htmlFor={`unit-f-${i}`}
                        error={errors.units?.[i]?.conversionFactor?.message}
                      >
                        <Input
                          id={`unit-f-${i}`}
                          aria-label={`Stock units in one (unit ${i + 1})`}
                          inputMode="decimal"
                          placeholder="Factor"
                          {...register(`units.${i}.conversionFactor`)}
                        />
                      </FormField>
                      <label className="mt-2 flex items-center gap-1.5 text-xs text-slate-700">
                        <Checkbox {...register(`units.${i}.isVariable`)} />
                        Variable
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove unit ${i + 1}`}
                        onClick={() => removeUnit(i)}
                        className="mt-1.5 rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </section>
              ) : null}

              {selectedItemType === 'GOODS' && !isVariantItem ? (
                <section className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
                    <Checkbox disabled={attributesLocked} {...register('hasVariants')} />
                    <span>This item has variants (e.g. Colour, Size)</span>
                  </label>
                  {errors.hasVariants?.message ? (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {errors.hasVariants.message}
                    </p>
                  ) : null}
                  {hasVariants ? (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500">
                        Choose up to 5 options. They cannot change once the first variant exists.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {activeAttributes.map((a) => {
                          const checked = attributeIds.includes(a.id);
                          return (
                            <label
                              key={a.id}
                              className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm ${
                                checked
                                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                                  : 'border-slate-200 text-slate-700'
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                disabled={
                                  attributesLocked || (!checked && attributeIds.length >= 5)
                                }
                                onChange={() =>
                                  setValue(
                                    'attributeIds',
                                    checked
                                      ? attributeIds.filter((id) => id !== a.id)
                                      : [...attributeIds, a.id],
                                    { shouldDirty: true, shouldValidate: true },
                                  )
                                }
                              />
                              {a.name}
                            </label>
                          );
                        })}
                        {activeAttributes.length === 0 ? (
                          <p className="text-xs text-amber-700">
                            No attributes yet. Add them in the Attributes tab first.
                          </p>
                        ) : null}
                      </div>
                      {errors.attributeIds?.message ? (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {errors.attributeIds.message}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          }
          footer={
            <FormActions
              onCancel={() => setModalOpen(false)}
              submitLabel={editing ? 'Save Item' : 'Create Item'}
              isSubmitting={createMutation.isPending || updateMutation.isPending}
            />
          }
        />
      </Drawer>
    </div>
  );
}
