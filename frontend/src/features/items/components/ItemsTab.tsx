'use client';

import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FilterBar } from '@/components/common/FilterBar';
import { SearchInput } from '@/components/common/SearchInput';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { ApiClientError } from '@/services/api/api-error';
import { useItems, useRetryItemSync, useToggleItemStatus } from '../hooks/useItems';
import type { Item, ItemType } from '../types/items.types';
import { ItemFormDrawer } from './ItemFormDrawer';
import { ItemGroupFilter } from './ItemGroupFilter';
import { buildItemColumns } from './itemColumns';

export function ItemsTab({ canEdit }: { canEdit: boolean }) {
  const [search, setSearch] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState<ItemType | ''>('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);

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
  const activeGroups = useMemo(() => (itemGroups ?? []).filter((g) => g.isActive), [itemGroups]);

  const toggleMutation = useToggleItemStatus();
  const retryMutation = useRetryItemSync();

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (item: Item) => {
    setEditing(item);
    setFormOpen(true);
  };

  const columns = buildItemColumns({
    canEdit,
    onEdit: openEdit,
    onRetry: (id) => retryMutation.mutate(id),
    retryPending: retryMutation.isPending,
    onToggle: (item) => toggleMutation.mutate({ id: item.id, isActive: item.isActive }),
    togglePending: toggleMutation.isPending,
  });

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
        <ItemGroupFilter
          groups={activeGroups}
          selectedIds={selectedGroupIds}
          onChange={(ids) => {
            setSelectedGroupIds(ids);
            resetPage();
          }}
        />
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

      {formOpen ? (
        <ItemFormDrawer
          key={editing?.id ?? 'new'}
          editing={editing}
          onClose={() => setFormOpen(false)}
        />
      ) : null}
    </div>
  );
}
