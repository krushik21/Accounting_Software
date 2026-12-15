/** Example bodies shown in Swagger (api-responses.ts). Realistic, never real data. */

const ID = '0b7c6f3e-2a51-4d8e-9f1a-6c2d4b8e1a90';
const TS = '2026-12-15T05:00:00.000Z';

export const EX_USER = {
  id: '5d9e2f10-7c3b-4a8e-b1d2-3e4f5a6b7c8d',
  email: 'test@yopmail.com',
  fullName: 'Owner',
  role: 'ADMIN',
  isActive: true,
  createdAt: TS,
};

export const EX_TOKENS = {
  accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…',
  refreshToken: 'rt_6f1c2d…',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: EX_USER,
};

export const EX_COMPANY = {
  id: ID,
  name: 'Shree Krishna Textiles',
  abbreviation: 'SKT',
  legalName: 'Shree Krishna Textiles Private Limited',
  gstin: '24AAPFU0939F1Z1',
  pan: 'AAPFU0939F',
  stateCode: '24',
  addressLine1: 'Plot 12, Ring Road',
  addressLine2: null,
  city: 'Surat',
  pincode: '395003',
  phone: '+91 98250 00000',
  email: 'accounts@example.com',
  booksStartDate: '2026-12-01',
  currency: 'INR',
  syncStatus: 'SUCCESS',
  syncError: null,
  accountingReady: true,
  accountingReadyAt: TS,
  createdAt: TS,
  updatedAt: TS,
};

const SYNC = { syncStatus: 'SUCCESS', syncError: null, createdAt: TS, updatedAt: TS };

export const EX_BANK = {
  id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  companyId: ID,
  bankName: 'HDFC Bank',
  accountName: 'HDFC Current A/c',
  accountNumber: '50200012345678',
  ifsc: 'HDFC0001234',
  branch: 'Ring Road, Surat',
  isDefault: true,
  isActive: true,
  erpLedger: 'HDFC Current A/c - SKT',
  erpBankAccount: 'HDFC Current A/c - HDFC Bank',
  createdById: EX_USER.id,
  ...SYNC,
};

export const EX_TERMS = {
  id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
  companyId: ID,
  name: 'Net 30 Days',
  creditDays: 30,
  isDefault: true,
  isActive: true,
  erpName: 'Net 30 Days',
  createdById: EX_USER.id,
  ...SYNC,
};

export const EX_LIST_ENTRY = {
  id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f',
  companyId: ID,
  listType: 'UOM',
  name: 'Roll',
  parentName: null,
  wholeNumberOnly: true,
  origin: 'ADDED',
  isActive: true,
  erpName: 'Roll',
  createdById: EX_USER.id,
  ...SYNC,
};

export const EX_SETTINGS = {
  bankTransferAccountId: EX_BANK.id,
  chequeAccountId: EX_BANK.id,
  upiAccountId: EX_BANK.id,
  defaultCustomerGroupId: 'd4e5f6a7-b8c9-4d0e-9f2a-3b4c5d6e7f80',
  defaultTerritoryId: 'e5f6a7b8-c9d0-4e1f-8a3b-4c5d6e7f8091',
  syncStatus: 'SUCCESS',
  syncError: null,
  updatedAt: TS,
};

export const EX_READINESS = {
  ready: false,
  items: [
    { key: 'company', label: 'Company set up in accounting', ok: true },
    { key: 'sync', label: 'All default masters sent to accounting', ok: true },
    {
      key: 'bank_account',
      label: 'Default company bank account',
      ok: true,
      detail: 'HDFC Current A/c - SKT',
    },
    {
      key: 'payment_modes',
      label: 'Payment modes linked to ledgers',
      ok: false,
      detail: 'UPI missing',
    },
  ],
};

export const EX_SYNC_JOB = {
  id: 'f6a7b8c9-d0e1-4f2a-9b4c-5d6e7f8091a2',
  tenantId: ID,
  entityType: 'BANK_ACCOUNT',
  entityId: EX_BANK.id,
  operation: 'UPSERT',
  status: 'FAILED',
  attempts: 8,
  maxAttempts: 8,
  nextAttemptAt: TS,
  lastError: 'ENGINE_UNAVAILABLE: ERPNext is unreachable',
  idempotencyKey: `UPSERT:${EX_BANK.id}:f6a7b8c9`,
  correlationId: '3f2b8c1e-6a1d-4c55-9b7a-0d2f4e6a9c11',
  lockedAt: null,
  lockedBy: null,
  completedAt: null,
  createdById: EX_USER.id,
  createdAt: TS,
  updatedAt: TS,
};
