'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mastersApi } from '../services/masters-api';
import type {
  CreateListEntryInput,
  CreatePaymentTermsInput,
  MasterListType,
  UpdateCompanySettingsInput,
  UpdateListEntryInput,
  UpdatePaymentTermsInput,
} from '../types/masters.types';

export const MASTERS_KEYS = {
  readiness: ['masters', 'readiness'] as const,
  paymentTerms: ['masters', 'payment-terms'] as const,
  settings: ['masters', 'settings'] as const,
  list: (type: MasterListType) => ['masters', 'list', type] as const,
};

export function useReadiness() {
  return useQuery({
    queryKey: MASTERS_KEYS.readiness,
    queryFn: () => mastersApi.getReadiness(),
  });
}

export function usePaymentTerms() {
  return useQuery({
    queryKey: MASTERS_KEYS.paymentTerms,
    queryFn: () => mastersApi.listPaymentTerms(),
    refetchInterval: (q) =>
      q.state.data?.some((item) => item.syncStatus === 'PENDING') ? 3000 : false,
  });
}

export function useCreatePaymentTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePaymentTermsInput) => mastersApi.createPaymentTerms(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.paymentTerms });
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.readiness });
    },
  });
}

export function useUpdatePaymentTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePaymentTermsInput }) =>
      mastersApi.updatePaymentTerms(id, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.paymentTerms });
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.readiness });
    },
  });
}

export function useRetryPaymentTermsSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => mastersApi.retryPaymentTermsSync(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.paymentTerms });
    },
  });
}

export function useMasterSettings() {
  return useQuery({
    queryKey: MASTERS_KEYS.settings,
    queryFn: () => mastersApi.getSettings(),
    refetchInterval: (q) => (q.state.data?.syncStatus === 'PENDING' ? 3000 : false),
  });
}

export function useUpdateMasterSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCompanySettingsInput) => mastersApi.updateSettings(input),
    meta: { successMessage: 'Settings saved' },
    onSuccess: (data) => {
      qc.setQueryData(MASTERS_KEYS.settings, data);
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.readiness });
    },
  });
}

export function useUploadPrintImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, file }: { kind: 'logo' | 'signature'; file: File }) =>
      mastersApi.uploadPrintImage(kind, file),
    onSuccess: (data) => {
      qc.setQueryData(MASTERS_KEYS.settings, data);
    },
  });
}

export function useRetrySettingsSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => mastersApi.retrySettingsSync(),
    onSuccess: (data) => {
      qc.setQueryData(MASTERS_KEYS.settings, data);
    },
  });
}

export function useMasterList(type: MasterListType, enabled = true) {
  return useQuery({
    queryKey: MASTERS_KEYS.list(type),
    queryFn: () => mastersApi.listEntries(type),
    enabled,
    refetchInterval: (q) =>
      q.state.data?.some((item) => item.syncStatus === 'PENDING') ? 3000 : false,
  });
}

export function useImportDefaultLists() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => mastersApi.importDefaultLists(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['masters', 'list'] });
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.readiness });
    },
  });
}

export function useCreateMasterListEntry(type: MasterListType) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateListEntryInput) => mastersApi.createEntry(type, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.list(type) });
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.readiness });
    },
  });
}

export function useUpdateMasterListEntry(type: MasterListType) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateListEntryInput }) =>
      mastersApi.updateEntry(type, id, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.list(type) });
    },
  });
}

export function useDeleteMasterListEntry(type: MasterListType) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => mastersApi.deleteEntry(type, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.list(type) });
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.readiness });
    },
  });
}

export function useRetryMasterListEntrySync(type: MasterListType) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => mastersApi.retryEntrySync(type, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MASTERS_KEYS.list(type) });
    },
  });
}
