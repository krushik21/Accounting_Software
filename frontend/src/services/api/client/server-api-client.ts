import axios, { type AxiosInstance } from 'axios';
import { getServerEnv } from '@/config/environment';
import { normalizeApiError } from '../api-error';

export function createServerApiClient(accessToken?: string): AxiosInstance {
  const { backendApiUrl } = getServerEnv();
  const client = axios.create({
    baseURL: backendApiUrl,
    timeout: 30_000,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
  });

  client.interceptors.response.use(
    (response) => response,
    (error: unknown) => Promise.reject(normalizeApiError(error)),
  );

  return client;
}
