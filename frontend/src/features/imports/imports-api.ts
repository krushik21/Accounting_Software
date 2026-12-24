import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type { ApiSuccessEnvelope } from '@/types/api.types';

export type ImportKind =
  | 'customers'
  | 'suppliers'
  | 'items'
  | 'opening-receivables'
  | 'opening-payables'
  | 'opening-stock'
  | 'journals';

export interface ImportRow {
  row: number;
  name: string;
  values: Record<string, string>;
  errors: string[];
}

export interface ImportResult {
  saved: boolean;
  total: number;
  ok: number;
  failed: number;
  headers: string[];
  rows: ImportRow[];
}

export const importsApi = {
  async sample(kind: ImportKind): Promise<Blob> {
    const res = await browserApiClient.get<Blob>(`/proxy/imports/${kind}/template`, {
      responseType: 'blob',
    });
    return res.data;
  },

  run(kind: ImportKind, file: File, save: boolean): Promise<ImportResult> {
    const body = new FormData();
    body.append('file', file);
    return unwrapApiResponse(
      browserApiClient.post<ApiSuccessEnvelope<ImportResult>>(
        `/proxy/imports/${kind}?save=${save}`,
        body,
        // a full file is saved row by row, which takes longer than a normal request
        { headers: { 'Content-Type': undefined }, timeout: 180_000 },
      ),
    );
  },
};
