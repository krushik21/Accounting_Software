import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type {
  AddressInput,
  BankAccountInput,
  ContactInput,
  ListPartiesParams,
  PaginatedParties,
  Party,
  PartyBody,
  PartyKind,
  TdsSectionsResponse,
} from '../types/party.types';

const BASE: Record<PartyKind, string> = {
  customer: API_ENDPOINTS.CUSTOMERS.BASE,
  supplier: API_ENDPOINTS.SUPPLIERS.BASE,
};

/** The list endpoints name their array after the party kind. */
interface RawList {
  customers?: Party[];
  suppliers?: Party[];
  total: number;
  page: number;
  pageSize: number;
}

export const partiesApi = {
  /** Testing only: whether the server offers demo data. */
  demoStatus(): Promise<{ enabled: boolean }> {
    return unwrapApiResponse(browserApiClient.get(API_ENDPOINTS.DEMO_PARTIES));
  },

  addDemoData(): Promise<{ customers: number; suppliers: number; items: number }> {
    return unwrapApiResponse(
      browserApiClient.post(API_ENDPOINTS.DEMO_PARTIES, undefined, { timeout: 120_000 }),
    );
  },

  async list(kind: PartyKind, params: ListPartiesParams): Promise<PaginatedParties> {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.pageSize) q.set('pageSize', String(params.pageSize));
    if (params.search?.trim()) q.set('search', params.search.trim());
    if (params.gstCategory) q.set('gstCategory', params.gstCategory);
    if (params.active) q.set('active', params.active);
    const qs = q.toString();
    const raw = await unwrapApiResponse<RawList>(
      browserApiClient.get(`${BASE[kind]}${qs ? `?${qs}` : ''}`),
    );
    return {
      parties: (kind === 'customer' ? raw.customers : raw.suppliers) ?? [],
      total: raw.total,
      page: raw.page,
      pageSize: raw.pageSize,
    };
  },

  get(kind: PartyKind, id: string): Promise<Party> {
    return unwrapApiResponse<Party>(browserApiClient.get(`${BASE[kind]}/${id}`));
  },

  create(kind: PartyKind, body: PartyBody): Promise<Party> {
    return unwrapApiResponse<Party>(browserApiClient.post(BASE[kind], body));
  },

  update(kind: PartyKind, id: string, body: PartyBody): Promise<Party> {
    return unwrapApiResponse<Party>(browserApiClient.patch(`${BASE[kind]}/${id}`, body));
  },

  setActive(kind: PartyKind, id: string, active: boolean): Promise<Party> {
    return unwrapApiResponse<Party>(
      browserApiClient.post(`${BASE[kind]}/${id}/${active ? 'enable' : 'disable'}`),
    );
  },

  retrySync(kind: PartyKind, id: string): Promise<Party> {
    return unwrapApiResponse<Party>(browserApiClient.post(`${BASE[kind]}/${id}/retry-sync`));
  },

  addAddress(kind: PartyKind, id: string, body: AddressInput): Promise<unknown> {
    return unwrapApiResponse(browserApiClient.post(`${BASE[kind]}/${id}/addresses`, body));
  },
  updateAddress(
    kind: PartyKind,
    id: string,
    addressId: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    return unwrapApiResponse(
      browserApiClient.patch(`${BASE[kind]}/${id}/addresses/${addressId}`, body),
    );
  },

  addContact(kind: PartyKind, id: string, body: ContactInput): Promise<unknown> {
    return unwrapApiResponse(browserApiClient.post(`${BASE[kind]}/${id}/contacts`, body));
  },
  updateContact(
    kind: PartyKind,
    id: string,
    contactId: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    return unwrapApiResponse(
      browserApiClient.patch(`${BASE[kind]}/${id}/contacts/${contactId}`, body),
    );
  },

  addBankAccount(kind: PartyKind, id: string, body: BankAccountInput): Promise<unknown> {
    return unwrapApiResponse(browserApiClient.post(`${BASE[kind]}/${id}/bank-accounts`, body));
  },
  updateBankAccount(
    kind: PartyKind,
    id: string,
    bankId: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    return unwrapApiResponse(
      browserApiClient.patch(`${BASE[kind]}/${id}/bank-accounts/${bankId}`, body),
    );
  },
  retryBankSync(kind: PartyKind, id: string, bankId: string): Promise<unknown> {
    return unwrapApiResponse(
      browserApiClient.post(`${BASE[kind]}/${id}/bank-accounts/${bankId}/retry-sync`),
    );
  },

  listTdsSections(): Promise<TdsSectionsResponse> {
    return unwrapApiResponse<TdsSectionsResponse>(
      browserApiClient.get(API_ENDPOINTS.TDS_SECTIONS.BASE),
    );
  },
  setTdsLedger(tdsPayableLedger: string): Promise<{ tdsPayableLedger: string }> {
    return unwrapApiResponse(
      browserApiClient.put(API_ENDPOINTS.TDS_SECTIONS.LEDGER, { tdsPayableLedger }),
    );
  },
  importTdsSections(): Promise<{ total: number; imported: number }> {
    return unwrapApiResponse(browserApiClient.post(API_ENDPOINTS.TDS_SECTIONS.IMPORT));
  },
};
