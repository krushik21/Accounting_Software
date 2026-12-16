'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { companyApi } from '../services/company-api';
import type { CreateCompanyInput, UpdateCompanyContactInput } from '../types/company.types';

export const COMPANY_QUERY_KEY = ['company', 'current'] as const;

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
