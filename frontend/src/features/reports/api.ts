import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';

export const reportsApi = {
  get<T>(path: string, params: Record<string, string | undefined>): Promise<T> {
    const q = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    );
    const qs = q.toString();
    return unwrapApiResponse<T>(
      browserApiClient.get(`/proxy/reports/${path}${qs ? `?${qs}` : ''}`),
    );
  },
};
