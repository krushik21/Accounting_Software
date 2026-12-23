'use client';

import { useQuery } from '@tanstack/react-query';
import { useCompanyBankAccounts } from '@/features/companies/hooks/useCompany';
import {
  useMasterList,
  useMasterSettings,
  usePaymentTerms,
} from '@/features/masters/hooks/useMasters';
import { useItems } from '@/features/items/hooks/useItems';
import { useParties, useTdsSections } from '@/features/parties/hooks/useParties';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import { tradeApi } from './api';
import { KINDS, PARTY_KIND } from './config';
import type { Side } from './types';

/** Everything a document form needs to fill its pick-lists (each is cached and shared). */
export function useLookups(side: Side, withTds = false) {
  const parties = useParties(PARTY_KIND[side], { pageSize: 200, active: 'true' });
  const items = useItems({ pageSize: 200 });
  const uoms = useMasterList('UOM');
  const warehouses = useMasterList('WAREHOUSE');
  const terms = usePaymentTerms();
  const banks = useCompanyBankAccounts();
  const tds = useTdsSections(withTds);
  const settings = useMasterSettings();
  return {
    // Only what accounting already has can go on a document.
    parties: (parties.data?.parties ?? []).filter((p) => p.erpName !== null),
    items: (items.data?.items ?? []).filter((i) => i.isActive && i.erpName !== null),
    uoms: (uoms.data ?? []).filter((u) => u.isActive),
    warehouses: (warehouses.data ?? []).filter((w) => w.isActive),
    terms: terms.data ?? [],
    banks: (banks.data ?? []).filter((b) => b.isActive),
    tdsSections: (tds.data?.sections ?? []).filter((s) => s.isActive),
    tdsLoading: tds.isLoading,
    settings: settings.data,
  };
}

/** Documents of one kind for the same side (e.g. open orders to copy lines from). */
/** Pick-list of orders / receipts or deliveries / invoices; with `partyId` the server sends only that party's. */
export function useSourceDocs(
  side: Side,
  key: 'order' | 'movement' | 'invoice',
  enabled = true,
  partyId?: string,
) {
  const kind = KINDS[side].find((k) => k.key === key)!;
  return useQuery({
    queryKey: ['trade', kind.path, 'source', partyId ?? 'all'],
    queryFn: () => tradeApi.list(kind, partyId ? { partyId } : undefined),
    enabled,
  });
}

export interface StockRow {
  itemId: string;
  warehouseId: string;
  uomId: string;
  lotNumber: string | null;
  qty: number;
}

/** What is in stock now, per item, unit, warehouse and lot (refreshed after any document changes stock). */
export function useStockBalance(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'balance', 'all'],
    queryFn: () => unwrapApiResponse<StockRow[]>(browserApiClient.get('/proxy/stock/balance')),
    enabled,
  });
}

/** Stock of one item and unit: in one warehouse (and lot), or in all warehouses together. */
export function stockOf(
  rows: StockRow[],
  itemId: string,
  uomId: string,
  warehouseId?: string,
  lotNumber?: string,
): number {
  return rows
    .filter(
      (r) =>
        r.itemId === itemId &&
        r.uomId === uomId &&
        (!warehouseId || r.warehouseId === warehouseId) &&
        (!lotNumber || r.lotNumber === lotNumber),
    )
    .reduce((s, r) => s + r.qty, 0);
}
