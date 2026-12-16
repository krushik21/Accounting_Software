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
