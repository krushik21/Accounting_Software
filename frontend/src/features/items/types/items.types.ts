import type { PaginatedMeta, PaginationParams } from '@/types/api.types';
import type { SyncStatus } from '@/types/common.types';

export type ItemType = 'GOODS' | 'SERVICE';
export type GstTreatment = 'TAXABLE' | 'NIL_RATED' | 'EXEMPT' | 'NON_GST';

export interface GstRateRow {
  validFrom?: string;
  /** Lowest net (before-GST) rate per stock unit this row applies to. */
  minNetRate?: number;
  /** Highest net rate (inclusive); null = no upper limit. */
  maxNetRate?: number | null;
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

/** The GST slabs the backend accepts (0, 0.25, 3, 5, 12, 18, 28, 40). */
export type GstRatePercent = 0 | 0.25 | 3 | 5 | 12 | 18 | 28 | 40;

export interface RateRowInput {
  validFrom: string;
  minNetRate?: number;
  maxNetRate?: number | null;
  gstRate: GstRatePercent;
  gstTreatment: GstTreatment;
}

export interface CreateHsnCodeInput {
  code: string;
  description?: string;
  rates?: RateRowInput[];
}

export interface UpdateHsnCodeInput {
  description?: string;
  isActive?: boolean;
}

export interface ItemUnit {
  uomId: string;
  name: string;
  conversionFactor: number | null;
  isVariable: boolean;
}

export interface ItemUnitInput {
  uomId: string;
  conversionFactor?: number;
  isVariable?: boolean;
}

export interface ItemAttributeLink {
  attributeId: string;
  name: string;
  value: string | null;
}

export interface ItemAttributeValue {
  id?: string;
  value: string;
  abbreviation: string;
}

export interface ItemAttribute {
  id: string;
  name: string;
  isNumeric: boolean;
  values?: ItemAttributeValue[];
  /** Decimals arrive from the API as strings. */
  fromRange?: number | string | null;
  toRange?: number | string | null;
  increment?: number | string | null;
  isActive: boolean;
  usedByVariants?: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
}

export interface CreateAttributeInput {
  name: string;
  isNumeric?: boolean;
  values?: { value: string; abbreviation: string }[];
  fromRange?: number;
  toRange?: number;
  increment?: number;
}

export interface UpdateAttributeInput {
  addValues?: { value: string; abbreviation: string }[];
  renameValues?: { value: string; newValue: string }[];
  fromRange?: number;
  toRange?: number;
  increment?: number;
  isActive?: boolean;
}

export interface Item {
  id: string;
  itemCode: string;
  itemName: string;
  description: string | null;
  itemType: ItemType;
  kind: 'PLAIN' | 'MAIN' | 'VARIANT';
  itemGroup: { id: string; name: string };
  stockUom: { id: string; name: string };
  hsnCode: { id: string; code: string; description: string | null };
  gstToday: GstRateRow[];
  canBuy: boolean;
  itcBlocked: boolean;
  canSell: boolean;
  hasVariants: boolean;
  variantCount: number;
  variantOf: { id: string; itemCode: string; itemName: string } | null;
  attributes: ItemAttributeLink[];
  units: ItemUnit[];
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
  itcBlocked?: boolean;
  canSell?: boolean;
  standardSellingRate?: number | null;
  standardBuyingRate?: number | null;
  trackLots?: boolean;
  attributeIds?: string[];
  units?: ItemUnitInput[];
}

export interface UpdateItemInput {
  itemName?: string;
  description?: string;
  itemType?: ItemType;
  itemGroupId?: string;
  stockUomId?: string;
  hsnCodeId?: string;
  canBuy?: boolean;
  itcBlocked?: boolean;
  canSell?: boolean;
  standardSellingRate?: number | null;
  standardBuyingRate?: number | null;
  trackLots?: boolean;
  attributeIds?: string[];
  units?: ItemUnitInput[];
}
