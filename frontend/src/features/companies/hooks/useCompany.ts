'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { companyApi } from '../services/company-api';
import type {
  CreateBankAccountInput,
  ErpConnectionInput,
  CreateCompanyInput,
  UpdateBankAccountInput,
  UpdateCompanyContactInput,
} from '../types/company.types';

export const COMPANY_QUERY_KEY = ['company', 'current'] as const;
export const COMPANIES_QUERY_KEY = ['companies'] as const;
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

/** Every company, for the picker shown after sign-in. */
export function useCompanies() {
  return useQuery({
    queryKey: COMPANIES_QUERY_KEY,
    queryFn: () => companyApi.list(),
    refetchInterval: (query) =>
      query.state.data?.some((c) => c.syncStatus === 'PENDING') ? 3000 : false,
  });
}

export function useSelectedCompanyId() {
  return useQuery({
    queryKey: ['company', 'selected'],
    queryFn: () => companyApi.selectedId(),
    staleTime: Infinity,
  });
}

export function useCreateCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCompanyInput) => companyApi.create(input),
    meta: { successMessage: 'Company created. It is being set up in accounting.' },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMPANIES_QUERY_KEY });
    },
  });
}

/** Tries a pasted ERPNext site and key. Saves nothing. */
export function useTestConnection() {
  return useMutation({
    mutationFn: (input: ErpConnectionInput) => companyApi.testConnection(input),
  });
}

export function useReplaceConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ErpConnectionInput) => companyApi.replaceConnection(input),
    meta: { successMessage: 'Key changed. Anything that was waiting is being sent again.' },
    onSuccess: (company) => {
      queryClient.setQueryData(COMPANY_QUERY_KEY, company);
      void queryClient.invalidateQueries({ queryKey: COMPANIES_QUERY_KEY });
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
