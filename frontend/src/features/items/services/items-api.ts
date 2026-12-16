import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import {
  browserApiClient,
  unwrapApiResponse,
} from '@/services/api/client/browser-api-client';
import type {
  CreateHsnCodeInput,
  CreateItemInput,
  HsnCode,
  Item,
  ItemAttribute,
  ListItemsParams,
  PaginatedItemsResponse,
  UpdateItemInput,
} from '../types/items.types';

export const itemsApi = {
  listItems(params: ListItemsParams): Promise<PaginatedItemsResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.itemType) query.set('itemType', params.itemType);
    if (params.itemGroupId) query.set('itemGroupId', params.itemGroupId);

    const qs = query.toString();
    return unwrapApiResponse<PaginatedItemsResponse>(
      browserApiClient.get(`${API_ENDPOINTS.ITEMS.BASE}${qs ? `?${qs}` : ''}`),
    );
  },

  createItem(input: CreateItemInput): Promise<Item> {
    return unwrapApiResponse<Item>(
      browserApiClient.post(API_ENDPOINTS.ITEMS.BASE, input),
    );
  },

  updateItem(id: string, input: UpdateItemInput): Promise<Item> {
    return unwrapApiResponse<Item>(
      browserApiClient.patch(API_ENDPOINTS.ITEMS.BY_ID(id), input),
    );
  },

  disableItem(id: string): Promise<Item> {
    return unwrapApiResponse<Item>(
      browserApiClient.post(API_ENDPOINTS.ITEMS.DISABLE(id)),
    );
  },

  enableItem(id: string): Promise<Item> {
    return unwrapApiResponse<Item>(
      browserApiClient.post(API_ENDPOINTS.ITEMS.ENABLE(id)),
    );
  },

  retryItemSync(id: string): Promise<Item> {
    return unwrapApiResponse<Item>(
      browserApiClient.post(API_ENDPOINTS.ITEMS.RETRY_SYNC(id)),
    );
  },

  listHsnCodes(search?: string): Promise<HsnCode[]> {
    const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return unwrapApiResponse<HsnCode[]>(
      browserApiClient.get(`${API_ENDPOINTS.HSN_CODES.BASE}${qs}`),
    );
  },

  createHsnCode(input: CreateHsnCodeInput): Promise<HsnCode> {
    return unwrapApiResponse<HsnCode>(
      browserApiClient.post(API_ENDPOINTS.HSN_CODES.BASE, input),
    );
  },

  importHsnCatalog(): Promise<{ total: number; added: number; updated: number }> {
    return unwrapApiResponse<{ total: number; added: number; updated: number }>(
      browserApiClient.post(API_ENDPOINTS.HSN_CODES.CATALOG_IMPORT),
    );
  },

  searchHsnCatalog(search: string): Promise<{ code: string; description: string }[]> {
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}&limit=10` : '?limit=10';
    return unwrapApiResponse<{ entries: { code: string; description: string }[] }>(
      browserApiClient.get(`${API_ENDPOINTS.HSN_CODES.CATALOG}${qs}`),
    ).then((res) => res.entries ?? []);
  },

  listAttributes(): Promise<ItemAttribute[]> {
    return unwrapApiResponse<ItemAttribute[]>(
      browserApiClient.get(API_ENDPOINTS.ITEM_ATTRIBUTES.BASE),
    );
  },

  importDefaultAttributes(): Promise<ItemAttribute[]> {
    return unwrapApiResponse<ItemAttribute[]>(
      browserApiClient.post(API_ENDPOINTS.ITEM_ATTRIBUTES.DEFAULTS),
    );
  },

  retryAttributeSync(id: string): Promise<ItemAttribute> {
    return unwrapApiResponse<ItemAttribute>(
      browserApiClient.post(API_ENDPOINTS.ITEM_ATTRIBUTES.RETRY_SYNC(id)),
    );
  },
};
