import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type { DocKind } from './config';
import type { TradeDoc } from './types';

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
  get(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.get(`${base(kind)}/${id}`));
  },
  create(kind: Pick<DocKind, 'path'>, body: Record<string, unknown>) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.post(base(kind), body));
  },
  submit(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.post(`${base(kind)}/${id}/submit`));
  },
  cancel(kind: Pick<DocKind, 'path'>, id: string, reason: string) {
    return unwrapApiResponse<TradeDoc>(
      browserApiClient.post(`${base(kind)}/${id}/cancel`, { reason }),
    );
  },
  /** Delete a draft: accounting's draft is removed, ours is kept as DELETED and hidden. */
  remove(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<{ id: string; code: string; status: string }>(
      browserApiClient.delete(`${base(kind)}/${id}`),
    );
  },
  retry(kind: Pick<DocKind, 'path'>, id: string) {
    return unwrapApiResponse<TradeDoc>(browserApiClient.post(`${base(kind)}/${id}/retry-sync`));
  },
};
