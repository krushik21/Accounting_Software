import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';

export type JournalKind = 'JOURNAL' | 'CONTRA' | 'DEPRECIATION' | 'OPENING' | 'GST_PAYMENT';

export const KINDS: Record<JournalKind, string> = {
  JOURNAL: 'Journal entry',
  CONTRA: 'Contra (cash and bank)',
  DEPRECIATION: 'Depreciation',
  OPENING: 'Opening balances',
  GST_PAYMENT: 'GST payment',
};

export interface JournalRow {
  id: string;
  code: string;
  postingDate: string;
  kind: JournalKind;
  narration: string;
  total: number;
  status: 'DRAFT' | 'SUBMITTED' | 'CANCELLED';
  version: number;
  syncStatus: string;
  syncError: string | null;
}

export interface Journal extends JournalRow {
  referenceNo: string | null;
  referenceDate: string | null;
  cancelReason: string | null;
  lines: { account: string; debit: number; credit: number; note: string | null }[];
  reversalOf: { id: string; code: string } | null;
  reversedBy: { id: string; code: string } | null;
  history: { action: string; by: string | null; at: string }[];
}

export interface LineForm {
  account: string;
  debit: string;
  credit: string;
  note: string;
}

export interface JournalFields {
  postingDate: string;
  kind: JournalKind;
  narration: string;
  referenceNo: string;
  referenceDate: string;
  lines: LineForm[];
}

interface Saved {
  id: string;
  code: string;
  version: number;
}

export const emptyLine = (): LineForm => ({ account: '', debit: '', credit: '', note: '' });

/** Lines the user left completely empty are not sent. */
const filled = (lines: LineForm[]) => lines.filter((l) => l.account || l.debit || l.credit || l.note);

export function requestBody(f: JournalFields) {
  return {
    postingDate: f.postingDate,
    kind: f.kind,
    narration: f.narration.trim(),
    ...(f.referenceNo.trim() ? { referenceNo: f.referenceNo.trim() } : {}),
    ...(f.referenceDate ? { referenceDate: f.referenceDate } : {}),
    lines: filled(f.lines).map((l) => ({
      account: l.account,
      debit: Number(l.debit || 0),
      credit: Number(l.credit || 0),
      ...(l.note.trim() ? { note: l.note.trim() } : {}),
    })),
  };
}

/** Totals in rupees, added in paise so that 0.1 + 0.2 is 0.3. */
export function totals(lines: { debit: string | number; credit: string | number }[]) {
  const sum = (side: 'debit' | 'credit') =>
    lines.reduce((t, l) => t + Math.round(Number(l[side] || 0) * 100), 0);
  const debit = sum('debit');
  const credit = sum('credit');
  return { debit: debit / 100, credit: credit / 100, difference: (debit - credit) / 100 };
}

export const syncing = (rows: { status: string; syncStatus: string }[]) =>
  rows.some(
    (r) => r.status !== 'DRAFT' && (r.syncStatus === 'PENDING' || r.syncStatus === 'PROCESSING'),
  );

/** A random id; `crypto.randomUUID` is missing when the app is opened over plain http. */
export const requestId = () =>
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0]! & (15 >> (Number(c) / 4)))).toString(16),
  );

const BASE = '/proxy/journals';

export const journalsApi = {
  list: (params: Record<string, string | number>) =>
    unwrapApiResponse<{ docs: JournalRow[]; total: number; page: number; pageSize: number }>(
      browserApiClient.get(BASE, { params }),
    ),
  get: (id: string) => unwrapApiResponse<Journal>(browserApiClient.get(`${BASE}/${id}`)),
  create: (clientRequestId: string, f: JournalFields) =>
    unwrapApiResponse<Saved>(browserApiClient.post(BASE, { clientRequestId, ...requestBody(f) })),
  update: (id: string, version: number, f: JournalFields) =>
    unwrapApiResponse<Saved>(
      browserApiClient.patch(`${BASE}/${id}`, { version, ...requestBody(f) }),
    ),
  remove: (id: string, version: number) =>
    unwrapApiResponse(browserApiClient.delete(`${BASE}/${id}`, { params: { version } })),
  submit: (id: string, version: number) =>
    unwrapApiResponse<Saved>(browserApiClient.post(`${BASE}/${id}/submit`, { version })),
  cancel: (id: string, version: number, reason: string) =>
    unwrapApiResponse<Saved>(browserApiClient.post(`${BASE}/${id}/cancel`, { version, reason })),
  reverse: (id: string, clientRequestId: string, date: string) =>
    unwrapApiResponse<Saved>(
      browserApiClient.post(`${BASE}/${id}/reverse`, { clientRequestId, date }),
    ),
  retry: (id: string) => unwrapApiResponse(browserApiClient.post(`${BASE}/${id}/retry-sync`)),
};
