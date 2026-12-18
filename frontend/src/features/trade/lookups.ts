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
    parties: parties.data?.parties ?? [],
    items: (items.data?.items ?? []).filter((i) => i.isActive),
    uoms: (uoms.data ?? []).filter((u) => u.isActive),
    warehouses: (warehouses.data ?? []).filter((w) => w.isActive),
    terms: terms.data ?? [],
    banks: (banks.data ?? []).filter((b) => b.isActive),
    tdsSections: (tds.data?.sections ?? []).filter((s) => s.isActive),
    settings: settings.data,
  };
}

/** Documents of one kind for the same side (e.g. open orders to copy lines from). */
export function useSourceDocs(side: Side, key: 'order' | 'movement' | 'invoice', enabled = true) {
  const kind = KINDS[side].find((k) => k.key === key)!;
  return useQuery({
    queryKey: ['trade', kind.path, 'source'],
    queryFn: () => tradeApi.list(kind),
    enabled,
  });
}
