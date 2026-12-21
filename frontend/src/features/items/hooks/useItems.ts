'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { itemsApi } from '../services/items-api';
import type {
  CreateAttributeInput,
  CreateHsnCodeInput,
  CreateItemInput,
  ListItemsParams,
  RateRowInput,
  UpdateAttributeInput,
  UpdateHsnCodeInput,
  UpdateItemInput,
} from '../types/items.types';

export const ITEMS_KEYS = {
  all: ['items'] as const,
  list: (params: ListItemsParams) => ['items', 'list', params] as const,
  hsn: (search?: string) => ['hsn-codes', search ?? ''] as const,
  attributes: ['item-attributes'] as const,
};

export function useItems(params: ListItemsParams) {
  return useQuery({
    queryKey: ITEMS_KEYS.list(params),
    queryFn: () => itemsApi.listItems(params),
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data?.items.some((i) => i.syncStatus === 'PENDING') ? 3000 : false,
  });
}

export function useCreateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateItemInput) => itemsApi.createItem(input),
    meta: { successMessage: 'Item created' },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.all });
    },
  });
}

export function useUpdateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateItemInput }) =>
      itemsApi.updateItem(id, input),
    meta: { successMessage: 'Item saved' },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.all });
    },
  });
}

export function useToggleItemStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      isActive ? itemsApi.disableItem(id) : itemsApi.enableItem(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.all });
    },
  });
}

export function useRetryItemSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => itemsApi.retryItemSync(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.all });
    },
  });
}

export function useHsnCodes(search?: string) {
  return useQuery({
    queryKey: ITEMS_KEYS.hsn(search),
    queryFn: () => itemsApi.listHsnCodes(search),
  });
}

export function useCreateHsnCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateHsnCodeInput) => itemsApi.createHsnCode(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hsn-codes'] });
    },
  });
}

export function useImportHsnCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => itemsApi.importHsnCatalog(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hsn-codes'] });
      void qc.invalidateQueries({ queryKey: ['hsn-catalog'] });
    },
  });
}

export function useSearchHsnCatalog(
  params: {
    search?: string;
    kind?: 'GOODS' | 'SERVICE' | '';
    page?: number;
    pageSize?: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: ['hsn-catalog', params],
    queryFn: () => itemsApi.searchHsnCatalog(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useItemAttributes() {
  return useQuery({
    queryKey: ITEMS_KEYS.attributes,
    queryFn: () => itemsApi.listAttributes(),
    refetchInterval: (q) => (q.state.data?.some((a) => a.syncStatus === 'PENDING') ? 3000 : false),
  });
}

export function useImportDefaultAttributes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => itemsApi.importDefaultAttributes(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.attributes });
    },
  });
}

export function useRetryAttributeSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => itemsApi.retryAttributeSync(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.attributes });
    },
  });
}

export function useUpdateHsnCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateHsnCodeInput }) =>
      itemsApi.updateHsnCode(id, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hsn-codes'] });
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.all });
    },
  });
}

export function useAddHsnRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RateRowInput }) =>
      itemsApi.addHsnRate(id, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hsn-codes'] });
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.all });
    },
  });
}

export function useCreateAttribute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAttributeInput) => itemsApi.createAttribute(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.attributes });
    },
  });
}

export function useUpdateAttribute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateAttributeInput }) =>
      itemsApi.updateAttribute(id, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ITEMS_KEYS.attributes });
    },
  });
}
