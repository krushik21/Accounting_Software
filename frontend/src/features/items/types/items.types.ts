import type { PaginatedMeta, PaginationParams } from '@/types/api.types';
import type { SyncStatus } from '@/types/common.types';

export type ItemType = 'GOODS' | 'SERVICE';
export type GstTreatment = 'TAXABLE' | 'NIL_RATED' | 'EXEMPT' | 'NON_GST';

export interface GstRateRow {
  id?: string;
  validFrom?: string;
  minAmount?: number | null;
  maxAmount?: number | null;
  gstRate: number;
  gstTreatment: GstTreatment;
}

export interface HsnCode {
  id: string;
  code: string;
  description: string | null;
  kind: ItemType;
  isActive: boolean;
  rates?: GstRateRow[];
  ratesToday?: GstRateRow[];
  itemCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateHsnCodeInput {
  code: string;
  description?: string;
  kind: ItemType;
  rates?: {
    validFrom: string;
    gstRate: number;
    gstTreatment: GstTreatment;
  }[];
}

export interface ItemAttributeValue {
  id?: string;
  value: string;
  abbr: string;
}

export interface ItemAttribute {
  id: string;
  name: string;
  numericValues: boolean;
  values?: ItemAttributeValue[];
  fromRange?: number | null;
  toRange?: number | null;
  increment?: number | null;
  isActive: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
}

export interface Item {
  id: string;
  itemCode: string;
  itemName: string;
  description: string | null;
  itemType: ItemType;
  kind: 'SIMPLE' | 'MAIN' | 'VARIANT';
  itemGroup: { id: string; name: string };
  stockUom: { id: string; name: string } | null;
  hsnCode: { id: string; code: string; description: string | null };
  gstToday: GstRateRow[];
  canBuy: boolean;
  canSell: boolean;
  hasVariants: boolean;
  variantCount: number;
  trackLots: boolean;
  standardSellingRate: number | null;
  standardBuyingRate: number | null;
  isUsed: boolean;
  isActive: boolean;
  erpName: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListItemsParams extends PaginationParams {
  itemType?: ItemType | '';
  itemGroupId?: string;
  itemGroupIds?: string[];
}

export interface PaginatedItemsResponse extends PaginatedMeta {
  items: Item[];
}

export interface CreateItemInput {
  itemCode?: string;
  itemName: string;
  description?: string;
  itemType: ItemType;
  itemGroupId: string;
  stockUomId?: string;
  hsnCodeId: string;
  canBuy?: boolean;
  canSell?: boolean;
  standardSellingRate?: number | null;
  standardBuyingRate?: number | null;
  trackLots?: boolean;
}

export interface UpdateItemInput {
  itemName?: string;
  description?: string;
  itemType?: ItemType;
  itemGroupId?: string;
  stockUomId?: string;
  hsnCodeId?: string;
  canBuy?: boolean;
  canSell?: boolean;
  standardSellingRate?: number | null;
  standardBuyingRate?: number | null;
  trackLots?: boolean;
}
