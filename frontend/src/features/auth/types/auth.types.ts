import type { AuthUser } from '@/types/common.types';

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface LoginResponse {
  user: AuthUser | null;
}

export interface LogoutResponse {
  loggedOut: boolean;
}
