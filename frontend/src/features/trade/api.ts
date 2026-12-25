import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type { DocKind } from './config';
import type { DocPage, TradeDoc } from './types';

const base = (kind: Pick<DocKind, 'path'>) => `/proxy/${kind.path}`;

export const tradeApi = {
  list(kind: Pick<DocKind, 'path'>, params?: Record<string, string | boolean | undefined>) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params ?? {}))
      if (v !== undefined && v !== '') q.set(k, String(v));
    const qs = q.toString();
    return unwrapApiResponse<TradeDoc[]>(
      browserApiClient.get(`${base(kind)}${qs ? `?${qs}` : ''}`),
    );
  },
  /** One page of a list, filtered on the server (so a thousand documents are not all fetched). */
  listPage(
    kind: Pick<DocKind, 'path'>,
    params: { page: number; pageSize: number; search?: string; status?: string },
  ) {
    const q = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.search) q.set('search', params.search);
    if (params.status) q.set('status', params.status);
    return unwrapApiResponse<DocPage>(browserApiClient.get(`${base(kind)}/page?${q.toString()}`));
  },
  get(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.get(`${base(kind)}/${id}`));
  },
  /** The printed copy of a submitted invoice or credit note. */
  async pdf(kind: Pick<DocKind, 'path'>, id: string): Promise<Blob> {
    const res = await browserApiClient.get<Blob>(`${base(kind)}/${id}/pdf`, {
      responseType: 'blob',
    });
    return res.data;
  },
  create(kind: Pick<DocKind, 'path'>, body: Record<string, unknown>) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.post(base(kind), body));
  },
  /** Save a draft again with new values (same number). */
  update(kind: Pick<DocKind, 'path'>, id: string, body: Record<string, unknown>) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.put(`${base(kind)}/${id}`, body));
  },
  submit(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.post(`${base(kind)}/${id}/submit`));
  },
  cancel(kind: Pick<DocKind, 'path'>, id: string, reason: string) {
    return unwrapApiResponse<TradeDoc>(
      browserApiClient.post(`${base(kind)}/${id}/cancel`, { reason }),
    );
  },
  /** Close a partly received / delivered order, or open a closed one again. */
  setClosed(kind: Pick<DocKind, 'path'>, id: string, closed: boolean) {
    return unwrapApiResponse<TradeDoc>(
      browserApiClient.post(`${base(kind)}/${id}/${closed ? 'close' : 'reopen'}`),
    );
  },
  /** Delete a draft: accounting's draft is removed, ours is kept as DELETED and hidden. */
  remove(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<{ id: string; code: string; status: string }>(
      browserApiClient.delete(`${base(kind)}/${id}`),
    );
  },
  /** Correct how a refused receipt / payment was made, and send it again. */
  fixDetails(
    kind: Pick<DocKind, 'path'>,
    id: string,
    body: {
      modeOfPayment: string;
      bankAccountId?: string | null;
      referenceNo?: string | null;
      referenceDate?: string | null;
    },
  ) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.put(`${base(kind)}/${id}/details`, body));
  },
  retry(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.post(`${base(kind)}/${id}/retry-sync`));
  },
};
