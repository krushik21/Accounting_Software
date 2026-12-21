import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type {
  CreateAttributeInput,
  CreateHsnCodeInput,
  CreateItemInput,
  HsnCode,
  Item,
  ItemAttribute,
  ListItemsParams,
  PaginatedItemsResponse,
  RateRowInput,
  UpdateAttributeInput,
  UpdateHsnCodeInput,
  UpdateItemInput,
} from '../types/items.types';

export const itemsApi = {
  listItems(params: ListItemsParams): Promise<PaginatedItemsResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.itemType) query.set('itemType', params.itemType);
    if (params.itemGroupIds?.length) {
      query.set('itemGroupIds', params.itemGroupIds.join(','));
    } else if (params.itemGroupId) {
      query.set('itemGroupId', params.itemGroupId);
    }

    const qs = query.toString();
    return unwrapApiResponse<PaginatedItemsResponse>(
      browserApiClient.get(`${API_ENDPOINTS.ITEMS.BASE}${qs ? `?${qs}` : ''}`),
    );
  },

  createItem(input: CreateItemInput): Promise<Item> {
    return unwrapApiResponse<Item>(browserApiClient.post(API_ENDPOINTS.ITEMS.BASE, input));
  },

  updateItem(id: string, input: UpdateItemInput): Promise<Item> {
    return unwrapApiResponse<Item>(browserApiClient.patch(API_ENDPOINTS.ITEMS.BY_ID(id), input));
  },

  disableItem(id: string): Promise<Item> {
    return unwrapApiResponse<Item>(browserApiClient.post(API_ENDPOINTS.ITEMS.DISABLE(id)));
  },

  enableItem(id: string): Promise<Item> {
    return unwrapApiResponse<Item>(browserApiClient.post(API_ENDPOINTS.ITEMS.ENABLE(id)));
  },

  retryItemSync(id: string): Promise<Item> {
    return unwrapApiResponse<Item>(browserApiClient.post(API_ENDPOINTS.ITEMS.RETRY_SYNC(id)));
  },

  listHsnCodes(search?: string): Promise<HsnCode[]> {
    const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return unwrapApiResponse<HsnCode[]>(
      browserApiClient.get(`${API_ENDPOINTS.HSN_CODES.BASE}${qs}`),
    );
  },

  createHsnCode(input: CreateHsnCodeInput): Promise<HsnCode> {
    return unwrapApiResponse<HsnCode>(browserApiClient.post(API_ENDPOINTS.HSN_CODES.BASE, input));
  },

  updateHsnCode(id: string, input: UpdateHsnCodeInput): Promise<HsnCode> {
    return unwrapApiResponse<HsnCode>(
      browserApiClient.patch(API_ENDPOINTS.HSN_CODES.BY_ID(id), input),
    );
  },

  addHsnRate(id: string, input: RateRowInput): Promise<HsnCode> {
    return unwrapApiResponse<HsnCode>(
      browserApiClient.post(API_ENDPOINTS.HSN_CODES.RATES(id), input),
    );
  },

  importHsnCatalog(): Promise<{ total: number; added: number; updated: number }> {
    return unwrapApiResponse<{ total: number; added: number; updated: number }>(
      browserApiClient.post(API_ENDPOINTS.HSN_CODES.CATALOG_IMPORT),
    );
  },

  searchHsnCatalog(params: {
    search?: string;
    kind?: 'GOODS' | 'SERVICE' | '';
    page?: number;
    pageSize?: number;
  }): Promise<{
    codes: {
      code: string;
      description: string;
      kind: 'GOODS' | 'SERVICE';
      usableOnItems: boolean;
    }[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.kind) query.set('kind', params.kind);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return unwrapApiResponse<{
      codes: {
        code: string;
        description: string;
        kind: 'GOODS' | 'SERVICE';
        usableOnItems: boolean;
      }[];
      total: number;
      page: number;
      pageSize: number;
    }>(browserApiClient.get(`${API_ENDPOINTS.HSN_CODES.CATALOG}${qs ? `?${qs}` : ''}`));
  },

  listAttributes(): Promise<ItemAttribute[]> {
    return unwrapApiResponse<ItemAttribute[]>(
      browserApiClient.get(API_ENDPOINTS.ITEM_ATTRIBUTES.BASE),
    );
  },

  createAttribute(input: CreateAttributeInput): Promise<ItemAttribute> {
    return unwrapApiResponse<ItemAttribute>(
      browserApiClient.post(API_ENDPOINTS.ITEM_ATTRIBUTES.BASE, input),
    );
  },

  updateAttribute(id: string, input: UpdateAttributeInput): Promise<ItemAttribute> {
    return unwrapApiResponse<ItemAttribute>(
      browserApiClient.patch(API_ENDPOINTS.ITEM_ATTRIBUTES.BY_ID(id), input),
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
