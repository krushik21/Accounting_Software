'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { IconButton } from '@/components/ui/icon-button';
import { Pencil, RefreshCw } from 'lucide-react';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import type { Item } from '../types/items.types';
import { formatRateBand } from './hsnRates';

interface ItemColumnActions {
  canEdit: boolean;
  onEdit: (item: Item) => void;
  onRetry: (id: string) => void;
  retryPending: boolean;
  onToggle: (item: Item) => void;
  togglePending: boolean;
}

export function buildItemColumns({
  canEdit,
  onEdit,
  onRetry,
  retryPending,
  onToggle,
  togglePending,
}: ItemColumnActions): ColumnDef<Item, unknown>[] {
  return [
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
              <IconButton
                variant="outline"
                size="sm"
                label="Retry sync"
                icon={RefreshCw}
                onClick={() => onRetry(row.original.id)}
                disabled={retryPending}
              />
            ) : null}
            <IconButton
              variant="outline"
              size="sm"
              label="Edit item"
              icon={Pencil}
              onClick={() => onEdit(row.original)}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => onToggle(row.original)}
              disabled={togglePending}
            >
              {row.original.isActive ? 'Disable' : 'Enable'}
            </Button>
          </div>
        ) : null,
    },
  ];
}
