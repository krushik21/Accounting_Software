import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';

export type BillSide = 'receivables' | 'payables';

export interface OpeningBill {
  id: string;
  code: string;
  party: string;
  billNo: string;
  billDate: string;
  dueDate: string;
  amount: number;
  outstanding: number;
  syncStatus: string;
  syncError: string | null;
}

export interface OpeningCash {
  id: string;
  code: string;
  account: string;
  amount: number;
  asOnDate: string;
  syncStatus: string;
  syncError: string | null;
}

export interface OpeningStock {
  id: string;
  code: string;
  item: string;
  warehouse: string;
  unit: string;
  lotNumber: string;
  qty: number;
  rate: number;
  amount: number;
  asOnDate: string;
  syncStatus: string;
  syncError: string | null;
}

export interface Opening {
  stock: OpeningStock[];
  receivables: OpeningBill[];
  payables: OpeningBill[];
  cashBank: OpeningCash[];
}

/** How often to reload the page's list: only while something is still on its way to accounting. */
export function refreshWhileSyncing(data: Opening | undefined): number | false {
  const rows = data ? [...data.receivables, ...data.payables, ...data.cashBank, ...data.stock] : [];
  return rows.some((r) => r.syncStatus === 'PENDING' || r.syncStatus === 'PROCESSING')
    ? 3000
    : false;
}

const BASE = '/proxy/opening';
const INVOICES = { receivables: '/proxy/sales-invoices', payables: '/proxy/purchase-invoices' };

export const openingApi = {
  list: () => unwrapApiResponse<Opening>(browserApiClient.get(BASE)),
  add: (side: BillSide | 'cash-bank' | 'stock', body: object) =>
    unwrapApiResponse<{ id: string }>(browserApiClient.post(`${BASE}/${side}`, body)),
  // an opening bill is a sales or purchase bill, so it is cancelled and resent like one
  cancelBill: (side: BillSide, id: string, reason: string) =>
    unwrapApiResponse(browserApiClient.post(`${INVOICES[side]}/${id}/cancel`, { reason })),
  retryBill: (side: BillSide, id: string) =>
    unwrapApiResponse(browserApiClient.post(`${INVOICES[side]}/${id}/retry-sync`)),
  cancelStock: (id: string) => unwrapApiResponse(browserApiClient.post(`${BASE}/stock/${id}/cancel`)),
  retryStock: (id: string) =>
    unwrapApiResponse(browserApiClient.post(`${BASE}/stock/${id}/retry-sync`)),
  cancelCash: (id: string) => unwrapApiResponse(browserApiClient.post(`${BASE}/cash-bank/${id}/cancel`)),
  retryCash: (id: string) =>
    unwrapApiResponse(browserApiClient.post(`${BASE}/cash-bank/${id}/retry-sync`)),
};
