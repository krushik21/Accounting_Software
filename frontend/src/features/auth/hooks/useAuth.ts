'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { APP_ROUTES } from '@/constants/routes';
import { authApi } from '../services/auth-api';
import type { LoginRequest } from '../types/auth.types';

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function useCurrentUser() {
  return useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: () => authApi.me(),
    staleTime: 60_000,
    retry: false,
  });
}

/** After signing in the admin first chooses the company to work in. */
export function useLogin(redirectTo: string = APP_ROUTES.COMPANIES) {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: LoginRequest) => authApi.login(payload),
    meta: { successMessage: 'Signed in' },
    onSuccess: (data) => {
      if (data.user) {
        queryClient.setQueryData(AUTH_QUERY_KEY, data.user);
      } else {
        void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      }
      router.replace(redirectTo);
      router.refresh();
    },
  });
}

export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.logout(),
    meta: { successMessage: 'Signed out' },
    onSettled: () => {
      queryClient.clear();
      router.replace(APP_ROUTES.LOGIN);
      router.refresh();
    },
  });
}
