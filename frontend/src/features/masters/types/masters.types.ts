import type { SyncStatus } from '@/types/common.types';

export type MasterListType =
  'CUSTOMER_GROUP' | 'SUPPLIER_GROUP' | 'ITEM_GROUP' | 'TERRITORY' | 'UOM' | 'WAREHOUSE';

export interface ReadinessItem {
  key: string;
  label: string;
  ok: boolean;
  detail?: string;
}

export interface ReadinessStatus {
  ready: boolean;
  items: ReadinessItem[];
}

export interface PaymentTerms {
  id: string;
  companyId: string;
  name: string;
  creditDays: number;
  discountPercent: string | number | null;
  discountDays: number | null;
  isDefault: boolean;
  isActive: boolean;
  erpName: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentTermsInput {
  name: string;
  creditDays: number;
  discountPercent?: number | null;
  discountDays?: number | null;
  isDefault?: boolean;
}

export interface UpdatePaymentTermsInput {
  creditDays?: number;
  discountPercent?: number | null;
  discountDays?: number | null;
  isDefault?: boolean;
  isActive?: boolean;
}

export interface MasterListEntry {
  id: string;
  companyId: string;
  listType: MasterListType;
  name: string;
  parentName: string | null;
  wholeNumberOnly: boolean;
  origin: string;
  isActive: boolean;
  erpName: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateListEntryInput {
  name: string;
  wholeNumberOnly?: boolean;
}

export interface UpdateListEntryInput {
  name?: string;
  isActive?: boolean;
  wholeNumberOnly?: boolean;
}

export interface CompanySettings {
  bankTransferAccountId: string | null;
  chequeAccountId: string | null;
  upiAccountId: string | null;
  defaultCustomerGroupId: string | null;
  defaultTerritoryId: string | null;
  poRequiredForPurchaseInvoice: boolean;
  soRequiredForSalesInvoice: boolean;
  supplierBillNoUnique: boolean;
  negativeStockAllowed: boolean;
  billQtyTolerancePercent: number;
  receiptQtyTolerancePercent: number;
  deliveryQtyTolerancePercent: number;
  booksLockedUntil: string | null;
  gstRoundOffPerComponent: boolean;
  termsAndConditions: string | null;
  msmeUdyamNo: string | null;
  lutNo: string | null;
  printBankAccountId: string | null;
  logoFile: string | null;
  signatureFile: string | null;
  syncStatus: SyncStatus | 'NOT_SET';
  syncError: string | null;
  updatedAt: string | null;
}

export interface UpdateCompanySettingsInput {
  bankTransferAccountId?: string | null;
  chequeAccountId?: string | null;
  upiAccountId?: string | null;
  defaultCustomerGroupId?: string | null;
  defaultTerritoryId?: string | null;
  poRequiredForPurchaseInvoice?: boolean;
  soRequiredForSalesInvoice?: boolean;
  supplierBillNoUnique?: boolean;
  negativeStockAllowed?: boolean;
  billQtyTolerancePercent?: number;
  receiptQtyTolerancePercent?: number;
  deliveryQtyTolerancePercent?: number;
  booksLockedUntil?: string | null;
  gstRoundOffPerComponent?: boolean;
  termsAndConditions?: string | null;
  msmeUdyamNo?: string | null;
  lutNo?: string | null;
  printBankAccountId?: string | null;
}

export interface ImportDefaultsResult {
  imported: Record<string, number>;
}
