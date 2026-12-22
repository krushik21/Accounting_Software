'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { formatDate } from '@/lib/date';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';

interface Row {
  id: string;
  code: string;
  postingDate: string;
  party: string;
  lines: { itemCode: string; itemName: string; qty: number; uom: string }[];
}

const SIDES = [
  {
    key: 'purchase',
    path: 'purchase-invoices',
    action: 'add-stock',
    verb: 'Add to stock',
    who: 'Bill',
  },
  {
    key: 'sales',
    path: 'sales-invoices',
    action: 'take-stock',
    verb: 'Take out of stock',
    who: 'Invoice',
  },
] as const;

function useWithoutStock(s: (typeof SIDES)[number]) {
  return useQuery({
    queryKey: ['stock', 'without-stock', s.key],
    queryFn: () => unwrapApiResponse<Row[]>(browserApiClient.get(`/proxy/${s.path}/without-stock`)),
  });
}

/**
 * Older bills / invoices (made before a document with no receipt / delivery moved stock itself) whose goods
 * never reached the stock figures. Each can be recorded once, in the warehouse the owner picks.
 */
export function UnstockedDocs() {
  const qc = useQueryClient();
  const warehouses = useMasterList('WAREHOUSE');
  const [wh, setWh] = useState<Record<string, string>>({});
  const purchaseQ = useWithoutStock(SIDES[0]);
  const salesQ = useWithoutStock(SIDES[1]);
  const queries = [
    { s: SIDES[0], q: purchaseQ },
    { s: SIDES[1], q: salesQ },
  ];
  const record = useMutation({
    mutationFn: ({
      side,
      id,
      warehouseId,
    }: {
      side: (typeof SIDES)[number];
      id: string;
      warehouseId: string;
    }) =>
      unwrapApiResponse(
        browserApiClient.post(`/proxy/${side.path}/${id}/${side.action}`, { warehouseId }),
      ),
    meta: { successMessage: 'Stock recorded' },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['stock'] });
      void qc.invalidateQueries({ queryKey: ['trade'] });
    },
  });

  const rows = queries.flatMap(({ s, q }) => (q.data ?? []).map((r) => ({ s, r })));
  if (!rows.length) return null;
  const active = (warehouses.data ?? []).filter((w) => w.isActive);

  return (
    <section className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <div>
        <h2 className="text-sm font-semibold text-amber-900">
          {rows.length} older {rows.length === 1 ? 'document' : 'documents'} never moved your stock
        </h2>
        <p className="text-sm text-amber-800">
          These bills / invoices have goods but no receipt / delivery note, and were made before a
          bill or invoice moved stock itself. Their goods are not in the figures below. Pick the
          warehouse and record each one once. If you already received or delivered the same goods
          separately, leave it alone.
        </p>
      </div>
      <ul className="space-y-2">
        {rows.map(({ s, r }) => (
          <li
            key={`${s.key}-${r.id}`}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-white p-3"
          >
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium text-slate-800">
                {s.who} {r.code} · {r.party} · {formatDate(r.postingDate)}
              </p>
              <p className="text-xs text-slate-600">
                {r.lines.map((l) => `${l.itemCode} ${l.itemName}: ${l.qty} ${l.uom}`).join(', ')}
              </p>
            </div>
            <Select
              aria-label={`Warehouse for ${r.code}`}
              className="w-48"
              value={wh[r.id] ?? ''}
              onChange={(e) => setWh((p) => ({ ...p, [r.id]: e.target.value }))}
            >
              <option value="">Select warehouse</option>
              {active.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={!wh[r.id] || record.isPending}
              onClick={() => record.mutate({ side: s, id: r.id, warehouseId: wh[r.id] })}
            >
              {s.verb}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
