export type PartyKind = 'customer' | 'supplier';

export type PartyType = 'COMPANY' | 'INDIVIDUAL' | 'PARTNERSHIP' | 'PROPRIETORSHIP';

export type GstCategory =
  | 'REGISTERED_REGULAR'
  | 'REGISTERED_COMPOSITION'
  | 'UNREGISTERED'
  | 'SEZ'
  | 'OVERSEAS'
  | 'UIN_HOLDERS'
  | 'DEEMED_EXPORT'
  | 'TAX_DEDUCTOR';

export type MsmeType = 'NONE' | 'MICRO' | 'SMALL' | 'MEDIUM';
export type AddressType = 'BILLING' | 'SHIPPING';
export type PartySyncStatus =
  'PENDING' | 'IN_PROGRESS' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'RETRY_REQUIRED';

export interface PartyAddress {
  id: string;
  addressType: AddressType;
  title: string;
  line1: string;
  line2: string | null;
  city: string;
  stateCode: string;
  pincode: string;
  country: string;
  gstin: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export interface PartyContact {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  mobile: string | null;
  phone: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export interface PartyBankAccount {
  id: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  branch: string | null;
  isDefault: boolean;
  isActive: boolean;
  syncStatus: PartySyncStatus;
  syncError: string | null;
}

interface NamedRef {
  id: string;
  name: string;
}

/** Fields common to customers and suppliers as returned by the API. */
export interface Party {
  id: string;
  code: string;
  name: string;
  gstCategory: GstCategory;
  gstin: string | null;
  pan: string | null;
  paymentTerms: (NamedRef & { creditDays: number }) | null;
  paymentTermsId: string | null;
  notes: string | null;
  isUsed: boolean;
  isActive: boolean;
  syncStatus: PartySyncStatus;
  syncError: string | null;
  /** Name in accounting; null until the record has reached it. */
  erpName: string | null;
  addresses: PartyAddress[];
  contacts: PartyContact[];
  bankAccounts: PartyBankAccount[];
  // customer
  customerType?: PartyType;
  customerGroup?: NamedRef;
  customerGroupId?: string;
  territory?: NamedRef;
  territoryId?: string;
  creditLimit?: number | null;
  // supplier
  supplierType?: PartyType;
  supplierGroup?: NamedRef;
  supplierGroupId?: string;
  tdsCategory?: NamedRef | null;
  tdsCategoryId?: string | null;
  reverseCharge?: boolean;
  msmeType?: MsmeType;
  udyamNo?: string | null;
}

export interface ListPartiesParams {
  page?: number;
  pageSize?: number;
  search?: string;
  gstCategory?: GstCategory | '';
  active?: 'true' | 'false' | '';
}

export interface PaginatedParties {
  parties: Party[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TdsSection {
  id: string;
  name: string;
  isActive: boolean;
  rates: { rate: number; singleThreshold: number; cumulativeThreshold: number }[];
}

export interface TdsSectionsResponse {
  tdsPayableLedger: string | null;
  sections: TdsSection[];
}

export interface AddressInput {
  addressType: AddressType;
  addressTitle?: string;
  line1: string;
  line2?: string;
  city: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
  isPrimary?: boolean;
}

export interface ContactInput {
  firstName: string;
  lastName?: string;
  email?: string;
  mobile?: string;
  phone?: string;
  isPrimary?: boolean;
}

export interface BankAccountInput {
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  branch?: string;
  isDefault?: boolean;
}

/** Create/update body: only the fields that apply to the party kind are sent. */
export type PartyBody = Record<string, unknown>;
