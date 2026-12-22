'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { formatINR } from '@/lib/currency';
import { downloadCsv, toCsv } from '../csv';

export interface Col<T> {
  h: string;
  v: (row: T) => string | number | null | undefined;
  /** An amount in rupees: shown as ₹, right-aligned, exported as a plain number. */
  money?: boolean;
  /** A count or quantity: right-aligned. */
  num?: boolean;
}

export function ReportTable<T>({
  title,
  rows,
  cols,
  file,
  emptyText = 'Nothing in this period.',
  server,
  loadAll,
}: {
  title: string;
  rows: T[];
  cols: Col<T>[];
  file: string;
  emptyText?: string;
  /** The server sent just this page: `rows` is that page and `total` counts every row. */
  server?: {
    page: number;
    pageSize: number;
    total: number;
    onPage: (page: number) => void;
    onPageSize: (size: number) => void;
  };
  /** Fetches every row, for the CSV download (used with `server`). */
  loadAll?: () => Promise<T[]>;
}) {
  // The accounting engine sends the whole report at once (balances need every row), so the pages
  // are cut here: a ledger of thousands of lines must not be drawn all together. CSV keeps all rows.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, lastPage);
  const shown = server ? rows : rows.slice((current - 1) * pageSize, current * pageSize);
  const total = server ? server.total : rows.length;

  const columns: ColumnDef<T, unknown>[] = cols.map((c) => ({
    header: c.h,
    meta: c.money || c.num ? { align: 'right' as const } : undefined,
    cell: ({ row }) => {
      const v = c.v(row.original);
      if (c.money) return formatINR(Number(v ?? 0));
      return v == null || v === '' ? '—' : String(v);
    },
  }));
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800">
          {title} <span className="font-normal text-slate-500">({total})</span>
        </h3>
        {total ? (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const all = loadAll ? await loadAll() : rows;
              downloadCsv(
                `${file}.csv`,
                toCsv(
                  cols.map((c) => c.h),
                  all.map((r) => cols.map((c) => c.v(r))),
                ),
              );
            }}
          >
            <Download className="h-4 w-4" />
            Download CSV
          </Button>
        ) : null}
      </div>
      <DataTable
        data={shown}
        columns={columns}
        emptyTitle={emptyText}
        emptyDescription="Try another date range."
        pagination={
          total > 25
            ? server
              ? {
                  page: server.page,
                  pageSize: server.pageSize,
                  total,
                  onPageChange: server.onPage,
                  onPageSizeChange: server.onPageSize,
                }
              : {
                  page: current,
                  pageSize,
                  total,
                  onPageChange: setPage,
                  onPageSizeChange: (n) => {
                    setPageSize(n);
                    setPage(1);
                  },
                }
            : undefined
        }
      />
    </section>
  );
}

export function Tiles({
  items,
}: {
  items: { label: string; value: number; note?: string; money?: boolean }[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((t) => (
        <div key={t.label} className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">{t.label}</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">
            {t.money === false ? t.value : formatINR(t.value)}
          </p>
          {t.note ? <p className="mt-0.5 text-xs text-slate-500">{t.note}</p> : null}
        </div>
      ))}
    </div>
  );
}
