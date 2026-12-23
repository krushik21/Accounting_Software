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
  /** Saved, but its ERPNext address and key are not given yet: setup in accounting has not started. */
  awaitingConnection: boolean;
  /**
   * The company's own ERPNext site. `own: false` with no site name = the shared site used before
   * every company got its own; while `awaitingConnection`, only the planned site name is known.
   */
  connection: {
    own: boolean;
    baseUrl: string | null;
    siteName: string | null;
    keyHint: string | null;
    checkedAt: string | null;
  };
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

/** The ERPNext site and key pasted by the admin. Sent once, never shown again. */
export interface ErpConnectionInput {
  baseUrl: string;
  siteName: string;
  apiKey: string;
  apiSecret: string;
}

export interface ConnectionCheck {
  id: 'address' | 'key' | 'permission' | 'apps' | 'site';
  label: string;
  ok: boolean;
  message: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  checks: ConnectionCheck[];
}

/** Where creating the company's ERPNext site from the app stands. */
export interface SiteStatus {
  /** False when this server cannot create sites: a key is pasted instead. */
  available: boolean;
  state: 'none' | 'creating' | 'ready' | 'failed' | 'connected';
}

export interface CreateCompanyInput extends UpdateCompanyContactInput {
  /** The ERPNext site this company will use; its address and key are added on the next screen. */
  erpSiteName: string;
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
