'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertCircle, ChevronDown, Pencil, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCreateItem,
  useHsnCodes,
  useItems,
  useRetryItemSync,
  useToggleItemStatus,
  useUpdateItem,
} from '../hooks/useItems';
import { itemFormSchema, type ItemFormValues } from '../schemas/items.schema';
import type { Item, ItemType } from '../types/items.types';

export function ItemsTab({ canEdit }: { canEdit: boolean }) {
  const [search, setSearch] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState<ItemType | ''>('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const groupMenuRef = useRef<HTMLDivElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);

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

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ItemFormValues>({
    resolver: zodResolver(itemFormSchema),
    defaultValues: {
      itemCode: '',
      itemName: '',
      description: '',
      itemType: 'GOODS',
      itemGroupId: '',
      stockUomId: '',
      hsnCodeId: '',
      canBuy: true,
      canSell: true,
      standardSellingRate: '',
      standardBuyingRate: '',
      trackLots: false,
    },
  });

  // eslint-disable-next-line react-hooks/incompatible-library
  const selectedItemType = watch('itemType');

  const activeGroups = (itemGroups ?? []).filter((g) => g.isActive);
  const activeUoms = (uoms ?? []).filter((u) => u.isActive);
  const matchingHsns = (hsnCodes ?? []).filter(
    (h) => h.isActive && h.kind === selectedItemType,
  );

  const openCreate = () => {
    setEditing(null);
    createMutation.reset();
    updateMutation.reset();
    reset({
      itemCode: '',
      itemName: '',
      description: '',
      itemType: '' as ItemType,
      itemGroupId: '',
      stockUomId: '',
      hsnCodeId: '',
      canBuy: true,
      canSell: true,
      standardSellingRate: '',
      standardBuyingRate: '',
      trackLots: false,
    });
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
      canSell: item.canSell,
      standardSellingRate:
        item.standardSellingRate !== null ? String(item.standardSellingRate) : '',
      standardBuyingRate:
        item.standardBuyingRate !== null ? String(item.standardBuyingRate) : '',
      trackLots: item.trackLots,
    });
    setModalOpen(true);
  };

  const onSubmit = (values: ItemFormValues) => {
    const sellingRate =
      values.standardSellingRate?.trim() !== '' ? Number(values.standardSellingRate) : null;
    const buyingRate =
      values.standardBuyingRate?.trim() !== '' ? Number(values.standardBuyingRate) : null;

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
            canSell: values.canSell,
            standardSellingRate: sellingRate,
            standardBuyingRate: buyingRate,
            ...(editing.isUsed
              ? {}
              : {
                  itemType: values.itemType,
                  stockUomId: values.itemType === 'GOODS' ? values.stockUomId : undefined,
                  trackLots: values.itemType === 'GOODS' ? values.trackLots : false,
                }),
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
        stockUomId: values.itemType === 'GOODS' ? values.stockUomId : undefined,
        hsnCodeId: values.hsnCodeId,
        canBuy: values.canBuy,
        canSell: values.canSell,
        standardSellingRate: sellingRate,
        standardBuyingRate: buyingRate,
        trackLots: values.itemType === 'GOODS' ? values.trackLots : false,
      },
      { onSuccess: () => setModalOpen(false) },
    );
  };

  const columns: ColumnDef<Item, unknown>[] = [
    {
      accessorKey: 'itemCode',
      header: 'Code',
      cell: ({ row }) => (
        <span className="font-mono text-xs font-semibold text-blue-700">
          {row.original.itemCode}
        </span>
      ),
    },
    {
      accessorKey: 'itemName',
      header: 'Item',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.itemName}</p>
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
        const rate = row.original.gstToday[0];
        return rate ? (
          <span className="text-xs font-medium text-slate-700">
            {rate.gstRate}% ({rate.gstTreatment})
          </span>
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

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.itemCode}` : 'Create Item'}
        className="max-w-2xl"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {modalError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{modalError.message}</span>
            </div>
          ) : null}

          <div className={editing ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3'}>
            {editing ? (
              <FormField label="Item Code" htmlFor="itemCode" error={errors.itemCode?.message}>
                <Input
                  id="itemCode"
                  className="font-mono uppercase"
                  disabled
                  {...register('itemCode')}
                />
              </FormField>
            ) : null}

            <FormField label="Item Name" htmlFor="itemName" required error={errors.itemName?.message}>
              <Input id="itemName" placeholder="40s Cotton Yarn" {...register('itemName')} />
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Type" htmlFor="itemType" required error={errors.itemType?.message}>
              <Select
                id="itemType"
                disabled={Boolean(editing?.isUsed)}
                {...register('itemType')}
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
                disabled={selectedItemType === 'SERVICE' || Boolean(editing?.isUsed)}
                {...register('stockUomId')}
              >
                <option value="">{selectedItemType === 'SERVICE' ? 'Nos (Auto)' : 'Select UOM'}</option>
                {activeUoms.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField
              label={selectedItemType === 'SERVICE' ? 'SAC Code' : 'HSN Code'}
              htmlFor="hsnCodeId"
              required
              error={errors.hsnCodeId?.message}
            >
              <Select id="hsnCodeId" {...register('hsnCodeId')}>
                <option value="">Select code</option>
                {matchingHsns.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.code}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Buying Rate (₹)"
              htmlFor="standardBuyingRate"
              error={errors.standardBuyingRate?.message}
            >
              <Input
                id="standardBuyingRate"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                {...register('standardBuyingRate')}
              />
            </FormField>

            <FormField
              label="Selling Rate (₹)"
              htmlFor="standardSellingRate"
              error={errors.standardSellingRate?.message}
            >
              <Input
                id="standardSellingRate"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                {...register('standardSellingRate')}
              />
            </FormField>
          </div>

          <FormField label="Description" htmlFor="description" error={errors.description?.message}>
            <Input id="description" placeholder="Optional item specifications" {...register('description')} />
          </FormField>

          <div className="flex flex-wrap gap-5 pt-1 text-sm text-slate-700">
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox {...register('canBuy')} />
              <span>Can Buy</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox {...register('canSell')} />
              <span>Can Sell</span>
            </label>
            {selectedItemType === 'GOODS' ? (
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox disabled={Boolean(editing?.isUsed)} {...register('trackLots')} />
                <span>Track Lots / Rolls</span>
              </label>
            ) : null}
          </div>

          <FormActions
            onCancel={() => setModalOpen(false)}
            submitLabel={editing ? 'Save Item' : 'Create Item'}
            isSubmitting={createMutation.isPending || updateMutation.isPending}
          />
        </form>
      </Dialog>
    </div>
  );
}
