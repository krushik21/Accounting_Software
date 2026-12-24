'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { FilterBar } from '@/components/common/FilterBar';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/tables/DataTable';
import { Checkbox } from '@/components/ui/checkbox';
import { Select } from '@/components/ui/select';
import { useItems } from '@/features/items/hooks/useItems';
import { useMasterList, useMasterSettings } from '@/features/masters/hooks/useMasters';
import { formatDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import { ApiClientError } from '@/services/api/api-error';
import { UnstockedDocs } from './UnstockedDocs';

interface Balance {
  itemId: string;
  warehouseId: string;
  uomId: string;
  lotNumber: string | null;
  qty: number;
}
interface Movement {
  id: string;
  postingDate: string;
  voucherType: string;
  item: { id: string; itemCode: string; itemName: string };
  warehouse: { id: string; name: string };
  uom: { id: string; name: string };
  lotNumber: string | null;
  qtyDelta: number;
  isReversal: boolean;
}

const VOUCHER: Record<string, string> = {
  OPENING_STOCK: 'Opening stock',
  PURCHASE_RECEIPT: 'Purchase receipt',
  PURCHASE_RETURN: 'Purchase return',
  DELIVERY_NOTE: 'Delivery note',
  SALES_RETURN: 'Sales return',
  PURCHASE_INVOICE: 'Purchase bill (no receipt)',
  SALES_INVOICE: 'Sales invoice (no delivery)',
  DEBIT_NOTE: 'Debit note (goods sent back)',
  CREDIT_NOTE: 'Credit note (goods came back)',
};

const qs = (p: Record<string, string>) => {
  const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v));
  return q.size ? `?${q}` : '';
};

const fmtQty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 });

export function StockModule() {
  const [tab, setTab] = useState<'balance' | 'moves'>('balance');
  const [warehouseId, setWarehouseId] = useState('');
  const [search, setSearch] = useState('');
  const [hideZero, setHideZero] = useState(true);

  const warehouses = useMasterList('WAREHOUSE');
  const uoms = useMasterList('UOM');
  const items = useItems({ pageSize: 200 });
  const settings = useMasterSettings();

  const balances = useQuery({
    queryKey: ['stock', 'balance', warehouseId],
    queryFn: () =>
      unwrapApiResponse<Balance[]>(
        browserApiClient.get(`/proxy/stock/balance${qs({ warehouseId })}`),
      ),
    placeholderData: keepPreviousData,
    enabled: tab === 'balance',
  });
  const moves = useQuery({
    queryKey: ['stock', 'ledger', warehouseId],
    queryFn: () =>
      unwrapApiResponse<Movement[]>(
        browserApiClient.get(`/proxy/stock/ledger${qs({ warehouseId, limit: '200' })}`),
      ),
    placeholderData: keepPreviousData,
    enabled: tab === 'moves',
  });

  const itemName = useMemo(
    () => new Map((items.data?.items ?? []).map((i) => [i.id, `${i.itemCode} · ${i.itemName}`])),
    [items.data],
  );
  const whName = useMemo(
    () => new Map((warehouses.data ?? []).map((w) => [w.id, w.name])),
    [warehouses.data],
  );
  const uomName = useMemo(() => new Map((uoms.data ?? []).map((u) => [u.id, u.name])), [uoms.data]);
  const q = search.trim().toLowerCase();

  const balanceRows = (balances.data ?? [])
    .filter(
      (b) =>
        (!hideZero || b.qty !== 0) &&
        (!q || (itemName.get(b.itemId) ?? '').toLowerCase().includes(q)),
    )
    .sort((a, b) => (itemName.get(a.itemId) ?? '').localeCompare(itemName.get(b.itemId) ?? ''));
  const moveRows = (moves.data ?? []).filter(
    (m) => !q || `${m.item.itemCode} ${m.item.itemName}`.toLowerCase().includes(q),
  );

  const balanceCols: ColumnDef<Balance, unknown>[] = [
    { header: 'Item', cell: ({ row }) => itemName.get(row.original.itemId) ?? row.original.itemId },
    { header: 'Warehouse', cell: ({ row }) => whName.get(row.original.warehouseId) ?? '—' },
    { header: 'Lot', cell: ({ row }) => row.original.lotNumber ?? '—' },
    {
      header: 'In stock',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className={cn('font-medium', row.original.qty < 0 && 'text-red-600')}>
          {fmtQty(row.original.qty)} {uomName.get(row.original.uomId) ?? ''}
        </span>
      ),
    },
  ];
  const moveCols: ColumnDef<Movement, unknown>[] = [
    { header: 'Date', cell: ({ row }) => formatDate(row.original.postingDate) },
    {
      header: 'Item',
      cell: ({ row }) => `${row.original.item.itemCode} · ${row.original.item.itemName}`,
    },
    { header: 'Warehouse', cell: ({ row }) => row.original.warehouse.name },
    {
      header: 'What happened',
      cell: ({ row }) => (
        <span className="flex items-center gap-1.5">
          {VOUCHER[row.original.voucherType] ?? row.original.voucherType}
          {row.original.isReversal ? <StatusBadge status="CANCELLED" label="Cancelled" /> : null}
        </span>
      ),
    },
    { header: 'Lot', cell: ({ row }) => row.original.lotNumber ?? '—' },
    {
      header: 'Change',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span
          className={cn(
            'font-medium',
            row.original.qtyDelta < 0 ? 'text-red-600' : 'text-emerald-700',
          )}
        >
          {row.original.qtyDelta > 0 ? '+' : ''}
          {fmtQty(row.original.qtyDelta)} {row.original.uom.name}
        </span>
      ),
    },
  ];

  const err =
    (tab === 'balance' ? balances.error : moves.error) instanceof ApiClientError
      ? ((tab === 'balance' ? balances.error : moves.error) as ApiClientError)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="What is in stock now, and every movement that got it there. Receipts add stock; deliveries and purchase returns take it out; a bill or invoice with no receipt or delivery moves it too; cancelling a document puts it back."
      />
      {settings.data?.negativeStockAllowed ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Negative stock is allowed in Settings, so a delivery can take an item below zero. Those
          rows show in red.
        </p>
      ) : null}
      <UnstockedDocs />
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['balance', 'Stock now'],
            ['moves', 'Movements'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              tab === k
                ? 'bg-blue-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search item" />
        <div className="w-52">
          <Select
            aria-label="Warehouse"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
          >
            <option value="">All warehouses</option>
            {(warehouses.data ?? [])
              .filter((w) => w.isActive)
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </Select>
        </div>
        {tab === 'balance' ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <Checkbox checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
            Hide items with zero stock
          </label>
        ) : null}
      </FilterBar>
      {tab === 'balance' ? (
        <DataTable
          data={balanceRows}
          columns={balanceCols}
          isLoading={balances.isLoading}
          error={err ? { message: err.message, correlationId: err.correlationId } : null}
          onRetry={() => void balances.refetch()}
          emptyTitle="No stock yet"
          emptyDescription="Submit a purchase receipt to bring goods into a warehouse."
        />
      ) : (
        <DataTable
          data={moveRows}
          columns={moveCols}
          isLoading={moves.isLoading}
          error={err ? { message: err.message, correlationId: err.correlationId } : null}
          onRetry={() => void moves.refetch()}
          emptyTitle="No stock movements yet"
          emptyDescription="Movements appear when you submit a receipt, delivery or return. Latest 200 shown."
        />
      )}
    </div>
  );
}
