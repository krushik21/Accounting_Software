import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import {
  browserApiClient,
  unwrapApiResponse,
} from '@/services/api/client/browser-api-client';
import type { AuthUser } from '@/types/common.types';
import type { LoginRequest, LoginResponse, LogoutResponse } from '../types/auth.types';

export const authApi = {
  login(payload: LoginRequest): Promise<LoginResponse> {
    return unwrapApiResponse<LoginResponse>(
      browserApiClient.post(API_ENDPOINTS.SESSION.LOGIN, payload),
    );
  },

  logout(): Promise<LogoutResponse> {
    return unwrapApiResponse<LogoutResponse>(
      browserApiClient.post(API_ENDPOINTS.SESSION.LOGOUT),
    );
  },

  me(): Promise<AuthUser> {
    return unwrapApiResponse<AuthUser>(
      browserApiClient.get(API_ENDPOINTS.SESSION.ME),
    );
  },
};
