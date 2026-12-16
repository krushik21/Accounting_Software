import type { SyncStatus } from '@/types/common.types';

export interface Company {
  id: string;
  name: string;
  abbreviation: string;
  legalName: string;
  gstin: string;
  pan: string;
  stateCode: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  pincode: string;
  phone: string | null;
  email: string | null;
  booksStartDate: string;
  currency: string;
  syncStatus: SyncStatus;
  syncError: string | null;
  accountingReady: boolean;
  accountingReadyAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateCompanyContactInput {
  addressLine1: string;
  addressLine2?: string;
  city: string;
  pincode: string;
  phone?: string;
  email?: string;
}

export interface CreateCompanyInput extends UpdateCompanyContactInput {
  name: string;
  abbreviation: string;
  legalName: string;
  gstin: string;
  stateCode: string;
  booksStartDate: string;
}

export interface CompanyBankAccount {
  id: string;
  companyId: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  branch: string | null;
  isDefault: boolean;
  isActive: boolean;
  erpLedger: string | null;
  erpBankAccount: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBankAccountInput {
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  branch?: string;
  isDefault?: boolean;
}

export interface UpdateBankAccountInput {
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  ifsc?: string;
  branch?: string;
  isDefault?: boolean;
  isActive?: boolean;
}
