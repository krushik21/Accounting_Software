'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { APP_ROUTES } from '@/constants/routes';
import { companyApi } from '../services/company-api';
import type {
  Company,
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
      return company && isSettingUp(company) ? 3000 : false;
    },
  });
}

/** Being set up in accounting right now (not waiting for its connection, not finished, not stuck). */
export function isSettingUp(
  c: Pick<Company, 'awaitingConnection' | 'accountingReady' | 'syncStatus'>,
) {
  return !c.awaitingConnection && !c.accountingReady && c.syncStatus !== 'FAILED';
}

/** Every company, for the picker shown after sign-in. */
export function useCompanies() {
  return useQuery({
    queryKey: COMPANIES_QUERY_KEY,
    queryFn: () => companyApi.list(),
    refetchInterval: (query) => (query.state.data?.some(isSettingUp) ? 3000 : false),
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
    meta: { successMessage: 'Company saved. Next, connect it to its ERPNext site.' },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMPANIES_QUERY_KEY });
    },
  });
}

/** Deletes the company being worked in, then goes back to the company list. */
export function useDeleteCompany() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (confirmName: string) => {
      const result = await companyApi.deleteCurrent(confirmName);
      // The company is gone: this browser must not keep asking for it.
      await companyApi.forgetSelected().catch(() => undefined);
      return result;
    },
    meta: { successMessage: 'Company deleted.' },
    onSuccess: () => {
      queryClient.clear();
      router.replace(APP_ROUTES.COMPANIES);
      router.refresh();
    },
  });
}

/** Tries a pasted ERPNext site and key. Saves nothing. */
export function useTestConnection() {
  return useMutation({
    mutationFn: (input: ErpConnectionInput) => companyApi.testConnection(input),
  });
}

/** The first connection of a saved company: its setup in accounting starts when this succeeds. */
export function useConnectCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ErpConnectionInput) => companyApi.saveConnection(input),
    meta: { successMessage: 'Connected. Setting up the company in ERPNext now.' },
    onSuccess: (company) => {
      queryClient.setQueryData(COMPANY_QUERY_KEY, company);
      void queryClient.invalidateQueries({ queryKey: COMPANIES_QUERY_KEY });
    },
  });
}

const siteKey = (companyId: string) => ['company', companyId, 'site'] as const;

/** Whether the app can create this company's ERPNext site, and how far it has got. */
export function useSiteStatus(companyId: string) {
  return useQuery({
    queryKey: siteKey(companyId),
    queryFn: () => companyApi.siteStatus(),
    refetchInterval: (query) => (query.state.data?.state === 'creating' ? 5000 : false),
  });
}

export function useCreateSite(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => companyApi.createSite(),
    onSuccess: (status) => {
      queryClient.setQueryData(siteKey(companyId), status);
      // Connected: the company now has its address and setup has started.
      if (status.state === 'connected') {
        void queryClient.invalidateQueries({ queryKey: COMPANIES_QUERY_KEY });
        void queryClient.invalidateQueries({ queryKey: COMPANY_QUERY_KEY });
      }
    },
  });
}

export function useReplaceConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ErpConnectionInput) => companyApi.saveConnection(input),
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
