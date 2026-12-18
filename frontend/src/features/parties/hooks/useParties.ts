'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { partiesApi } from '../services/parties-api';
import type { ListPartiesParams, Party, PartyBody, PartyKind } from '../types/party.types';

export const PARTY_KEYS = {
  all: (kind: PartyKind) => ['parties', kind] as const,
  list: (kind: PartyKind, params: ListPartiesParams) => ['parties', kind, 'list', params] as const,
  one: (kind: PartyKind, id: string) => ['parties', kind, 'one', id] as const,
  tds: ['tds-sections'] as const,
};

const isPending = (p: Party) => p.syncStatus === 'PENDING';

export function useParties(kind: PartyKind, params: ListPartiesParams) {
  return useQuery({
    queryKey: PARTY_KEYS.list(kind, params),
    queryFn: () => partiesApi.list(kind, params),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.parties.some(isPending) ? 3000 : false),
  });
}

export function useParty(kind: PartyKind, id: string | null) {
  return useQuery({
    queryKey: PARTY_KEYS.one(kind, id ?? ''),
    queryFn: () => partiesApi.get(kind, id!),
    enabled: Boolean(id),
  });
}

export function useTdsSections(enabled: boolean) {
  return useQuery({
    queryKey: PARTY_KEYS.tds,
    queryFn: () => partiesApi.listTdsSections(),
    enabled,
  });
}

/** Every write refreshes the lists and the open party. */
function useInvalidate(kind: PartyKind) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: PARTY_KEYS.all(kind) });
}

export function useCreateParty(kind: PartyKind) {
  const done = useInvalidate(kind);
  return useMutation({
    mutationFn: (body: PartyBody) => partiesApi.create(kind, body),
    meta: { successMessage: `${kind === 'customer' ? 'Customer' : 'Supplier'} created` },
    onSuccess: () => void done(),
  });
}

export function useUpdateParty(kind: PartyKind) {
  const done = useInvalidate(kind);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: PartyBody }) =>
      partiesApi.update(kind, id, body),
    meta: { successMessage: `${kind === 'customer' ? 'Customer' : 'Supplier'} saved` },
    onSuccess: () => void done(),
  });
}

export function useTogglePartyActive(kind: PartyKind) {
  const done = useInvalidate(kind);
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      partiesApi.setActive(kind, id, active),
    meta: { successMessage: 'Status updated' },
    onSuccess: () => void done(),
  });
}

export function useRetryPartySync(kind: PartyKind) {
  const done = useInvalidate(kind);
  return useMutation({
    mutationFn: (id: string) => partiesApi.retrySync(kind, id),
    onSuccess: () => void done(),
  });
}

type ChildKind = 'address' | 'contact' | 'bank';

/** Add / edit one address, contact or bank account of a party. */
export function usePartyChildMutation(kind: PartyKind, partyId: string, child: ChildKind) {
  const done = useInvalidate(kind);
  return useMutation({
    mutationFn: ({ childId, body }: { childId?: string; body: Record<string, unknown> }) => {
      if (child === 'address')
        return childId
          ? partiesApi.updateAddress(kind, partyId, childId, body)
          : partiesApi.addAddress(kind, partyId, body as never);
      if (child === 'contact')
        return childId
          ? partiesApi.updateContact(kind, partyId, childId, body)
          : partiesApi.addContact(kind, partyId, body as never);
      return childId
        ? partiesApi.updateBankAccount(kind, partyId, childId, body)
        : partiesApi.addBankAccount(kind, partyId, body as never);
    },
    onSuccess: () => void done(),
  });
}

export function useRetryBankSync(kind: PartyKind, partyId: string) {
  const done = useInvalidate(kind);
  return useMutation({
    mutationFn: (bankId: string) => partiesApi.retryBankSync(kind, partyId, bankId),
    onSuccess: () => void done(),
  });
}

export function useTdsSetup() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: PARTY_KEYS.tds });
  return {
    importSections: useMutation({
      mutationFn: () => partiesApi.importTdsSections(),
      onSuccess: () => void refresh(),
    }),
    saveLedger: useMutation({
      mutationFn: (ledger: string) => partiesApi.setTdsLedger(ledger),
      onSuccess: () => void refresh(),
    }),
  };
}
