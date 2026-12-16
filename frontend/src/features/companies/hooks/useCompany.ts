'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { companyApi } from '../services/company-api';
import type {
  CreateBankAccountInput,
  CreateCompanyInput,
  UpdateBankAccountInput,
  UpdateCompanyContactInput,
} from '../types/company.types';

export const COMPANY_QUERY_KEY = ['company', 'current'] as const;
export const COMPANY_BANKS_QUERY_KEY = ['company', 'bank-accounts'] as const;

export function useCurrentCompany(enabled = true) {
  return useQuery({
    queryKey: COMPANY_QUERY_KEY,
    queryFn: () => companyApi.getCurrent(),
    enabled,
    refetchInterval: (query) => {
      const company = query.state.data;
      return company && company.syncStatus === 'PENDING' ? 3000 : false;
    },
  });
}

export function useCreateCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCompanyInput) => companyApi.create(input),
    onSuccess: (company) => {
      queryClient.setQueryData(COMPANY_QUERY_KEY, company);
    },
  });
}

export function useUpdateCompanyContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCompanyContactInput) => companyApi.updateContact(input),
    onSuccess: (company) => {
      queryClient.setQueryData(COMPANY_QUERY_KEY, company);
    },
  });
}

export function useRetryCompanySync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => companyApi.retrySync(),
    onSuccess: (company) => {
      queryClient.setQueryData(COMPANY_QUERY_KEY, company);
    },
  });
}

export function useCompanyBankAccounts(enabled = true) {
  return useQuery({
    queryKey: COMPANY_BANKS_QUERY_KEY,
    queryFn: () => companyApi.listBankAccounts(),
    enabled,
    refetchInterval: (query) => {
      const accounts = query.state.data;
      return accounts?.some((a) => a.syncStatus === 'PENDING') ? 3000 : false;
    },
  });
}

export function useCreateBankAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBankAccountInput) => companyApi.createBankAccount(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMPANY_BANKS_QUERY_KEY });
    },
  });
}

export function useUpdateBankAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBankAccountInput }) =>
      companyApi.updateBankAccount(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMPANY_BANKS_QUERY_KEY });
    },
  });
}

export function useRetryBankAccountSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => companyApi.retryBankAccountSync(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMPANY_BANKS_QUERY_KEY });
    },
  });
}
