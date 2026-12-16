import axios, { type AxiosInstance } from 'axios';
import { publicEnv } from '@/config/environment';
import type { ApiSuccessEnvelope } from '@/types/api.types';
import { normalizeApiError } from '../api-error';

export const browserApiClient: AxiosInstance = axios.create({
  baseURL: publicEnv.apiBaseUrl,
  timeout: 30_000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

browserApiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => Promise.reject(normalizeApiError(error)),
);

export async function unwrapApiResponse<T>(
  promise: Promise<{ data: ApiSuccessEnvelope<T> }>,
): Promise<T> {
  const response = await promise;
  return response.data.data;
}
