'use client';

import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { tradeApi } from './api';
import type { DocKind } from './config';

export const TRADE_KEYS = {
  all: ['trade'] as const,
  list: (path: string, params?: object) => ['trade', path, 'list', params ?? {}] as const,
};

export function useDocs(
  kind: Pick<DocKind, 'path'>,
  params?: Record<string, string | boolean | undefined>,
  enabled = true,
) {
  return useQuery({
    queryKey: TRADE_KEYS.list(kind.path, params),
    queryFn: () => tradeApi.list(kind, params),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data?.some((d) => d.syncStatus === 'PENDING' || d.syncStatus === 'IN_PROGRESS')
        ? 3000
        : false,
  });
}

export function useDocPage(
  kind: Pick<DocKind, 'path'>,
  params: { page: number; pageSize: number; search?: string; status?: string },
) {
  return useQuery({
    queryKey: TRADE_KEYS.list(kind.path, { page: params }),
    queryFn: () => tradeApi.listPage(kind, params),
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data?.docs.some((d) => d.syncStatus === 'PENDING' || d.syncStatus === 'IN_PROGRESS')
        ? 3000
        : false,
  });
}

/** Any document change can alter stock, balances and other lists, so refresh the whole trade cache. */
function useRefresh() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: TRADE_KEYS.all }),
      qc.invalidateQueries({ queryKey: ['stock'] }),
    ]);
}

export function useCreateDoc(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => tradeApi.create(kind, body),
    meta: { successMessage: `${kind.label} saved as a draft. Submit it when it is correct` },
    onSuccess: () => void done(),
  });
}

export function useUpdateDoc(kind: DocKind, id: string) {
  const done = useRefresh();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => tradeApi.update(kind, id, body),
    meta: { successMessage: `${kind.label} saved` },
    onSuccess: () => void done(),
  });
}

/** One save button for both cases: a new draft, or a draft that is being edited. */
export function useSaveDoc(kind: DocKind, editId?: string) {
  const create = useCreateDoc(kind);
  const update = useUpdateDoc(kind, editId ?? '');
  return editId ? update : create;
}

export function useSubmitDoc(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: (id: string) => tradeApi.submit(kind, id),
    meta: { successMessage: `${kind.label} submitted` },
    onSuccess: () => void done(),
  });
}

export function useCancelDoc(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      tradeApi.cancel(kind, id, reason),
    meta: { successMessage: `${kind.label} cancelled` },
    onSuccess: () => void done(),
  });
}

export function useCloseOrder(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: ({ id, closed }: { id: string; closed: boolean }) =>
      tradeApi.setClosed(kind, id, closed),
    meta: { successMessage: `${kind.label} updated` },
    onSuccess: () => void done(),
  });
}

export function useDeleteDoc(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: (id: string) => tradeApi.remove(kind, id),
    meta: { successMessage: `${kind.label} draft deleted` },
    onSuccess: () => void done(),
  });
}

export function useFixPaymentDetails(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: ({ id, ...body }: Parameters<typeof tradeApi.fixDetails>[2] & { id: string }) =>
      tradeApi.fixDetails(kind, id, body),
    meta: { successMessage: 'Corrected and sent again' },
    onSuccess: () => void done(),
  });
}

export function useRetryDoc(kind: DocKind) {
  const done = useRefresh();
  return useMutation({
    mutationFn: (id: string) => tradeApi.retry(kind, id),
    meta: { successMessage: 'Retry queued' },
    onSuccess: () => void done(),
  });
}
