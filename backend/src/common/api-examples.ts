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
  awaitingConnection: false,
  connection: {
    own: true,
    baseUrl: 'https://erp.example.com',
    siteName: 'skt.example.com',
    keyHint: '…a1b2',
    checkedAt: TS,
  },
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
  poRequiredForPurchaseInvoice: false,
  soRequiredForSalesInvoice: false,
  supplierBillNoUnique: true,
  negativeStockAllowed: false,
  gstRoundOffPerComponent: false,
  billQtyTolerancePercent: 0,
  receiptQtyTolerancePercent: 0,
  deliveryQtyTolerancePercent: 0,
  booksLockedUntil: null,
  termsAndConditions: '1. Goods once sold will not be taken back.\n2. Subject to Surat jurisdiction.',
  msmeUdyamNo: 'UDYAM-GJ-22-0012345',
  lutNo: 'AD240326001234A',
  printBankAccountId: EX_BANK.id,
  logoFile: '/files/company-logo.png',
  signatureFile: '/files/authorised-signature.png',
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

// ---- items (REQ-ITM-001..010)

const GST_ROWS = [
  { validFrom: '2025-09-22', minNetRate: 0, maxNetRate: 2500, gstRate: 5, gstTreatment: 'TAXABLE' },
  {
    validFrom: '2025-09-22',
    minNetRate: 2500.01,
    maxNetRate: null,
    gstRate: 18,
    gstTreatment: 'TAXABLE',
  },
];

export const EX_ATTRIBUTE = {
  id: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c01',
  companyId: ID,
  name: 'Colour',
  isNumeric: false,
  fromRange: null,
  toRange: null,
  increment: null,
  isActive: true,
  erpName: 'Colour',
  createdById: EX_USER.id,
  ...SYNC,
  values: [
    {
      id: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c11',
      attributeId: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c01',
      value: 'Red',
      abbreviation: 'RED',
      sortOrder: 0,
    },
    {
      id: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c12',
      attributeId: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c01',
      value: 'Blue',
      abbreviation: 'BLU',
      sortOrder: 1,
    },
  ],
  usedByVariants: false,
};

export const EX_HSN = {
  id: 'b1c2d3e4-0000-4b1c-9d2e-3f4a5b6c7d01',
  code: '620520',
  description: 'Men’s or boys’ shirts of cotton',
  kind: 'GOODS',
  isActive: true,
  createdById: EX_USER.id,
  createdAt: TS,
  updatedAt: TS,
  rates: GST_ROWS.map((r, i) => ({
    id: `b1c2d3e4-0000-4b1c-9d2e-3f4a5b6c7d1${i}`,
    hsnCodeId: 'b1c2d3e4-0000-4b1c-9d2e-3f4a5b6c7d01',
    ...r,
    validFrom: '2025-09-22T00:00:00.000Z',
    createdById: EX_USER.id,
    createdAt: TS,
  })),
  ratesToday: GST_ROWS,
  itemCount: 7,
};

export const EX_ITEM = {
  id: 'c1d2e3f4-0000-4c1d-8e2f-3a4b5c6d7e01',
  itemCode: 'SHIRT-CTN',
  itemName: 'Cotton Shirt',
  description: 'Full sleeve cotton shirt',
  itemType: 'GOODS',
  kind: 'MAIN',
  itemGroup: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e80', name: 'Garments' },
  stockUom: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e81', name: 'Piece' },
  hsnCode: { id: EX_HSN.id, code: '620520', description: EX_HSN.description },
  gstToday: GST_ROWS,
  canBuy: true,
  canSell: true,
  hasVariants: true,
  variantOf: null,
  variantCount: 6,
  attributes: [
    { attributeId: EX_ATTRIBUTE.id, name: 'Colour', value: null },
    { attributeId: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c02', name: 'Size', value: null },
  ],
  units: [
    {
      uomId: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e82',
      name: 'Box',
      conversionFactor: 10,
      isVariable: false,
    },
  ],
  trackLots: false,
  standardSellingRate: 899,
  standardBuyingRate: 610,
  isUsed: false,
  isActive: true,
  erpName: 'SHIRT-CTN',
  syncStatus: 'SUCCESS',
  syncError: null,
  createdById: EX_USER.id,
  createdAt: TS,
  updatedAt: TS,
};

export const EX_VARIANT = {
  ...EX_ITEM,
  id: 'c1d2e3f4-0000-4c1d-8e2f-3a4b5c6d7e02',
  itemCode: 'SHIRT-CTN-RED-M',
  itemName: 'Cotton Shirt - Red - M',
  kind: 'VARIANT',
  hasVariants: false,
  variantOf: { id: EX_ITEM.id, itemCode: 'SHIRT-CTN', itemName: 'Cotton Shirt' },
  variantCount: 0,
  attributes: [
    { attributeId: EX_ATTRIBUTE.id, name: 'Colour', value: 'Red' },
    { attributeId: 'a1b2c3d4-0000-4a1b-8c2d-3e4f5a6b7c02', name: 'Size', value: 'M' },
  ],
  erpName: 'SHIRT-CTN-RED-M',
};

export const EX_TDS_SECTION = {
  id: 'd1e2f3a4-0000-4d1e-8f2a-3b4c5d6e7f01',
  code: '194C - Individual/HUF',
  section: '194C',
  description: 'Payment to Contractors - Individual/HUF',
  ratePercent: 1,
  singleThreshold: 30000,
  cumulativeThreshold: 100000,
  isActive: true,
  erpName: '194C - Individual/HUF',
  ...SYNC,
};

export const EX_SUPPLIER_BANK = {
  id: 'e1f2a3b4-0000-4e1f-8a2b-3c4d5e6f7a11',
  supplierId: 'e1f2a3b4-0000-4e1f-8a2b-3c4d5e6f7a01',
  bankName: 'HDFC Bank',
  accountNumber: '50200012345678',
  ifscCode: 'HDFC0001234',
  branchName: 'Ring Road Surat',
  accountHolderName: 'Ramesh Textiles Pvt Ltd',
  isDefault: true,
  isActive: true,
  erpName: '50200012345678 - HDFC Bank',
  ...SYNC,
};

export const EX_SUPPLIER = {
  id: 'e1f2a3b4-0000-4e1f-8a2b-3c4d5e6f7a01',
  supplierCode: 'SUPP-0001',
  supplierName: 'Ramesh Textiles Pvt Ltd',
  supplierType: 'COMPANY',
  supplierGroup: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e85', name: 'Fabric Mills' },
  country: 'India',
  currency: 'INR',
  paymentTerms: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e86', name: 'Net 30 Days' },
  gstCategory: 'REGISTERED_REGULAR',
  gstin: '24AAACR5055K1ZD',
  pan: 'AAACR5055K',
  tdsSection: { id: EX_TDS_SECTION.id, code: EX_TDS_SECTION.code, ratePercent: 1 },
  msmeType: 'SMALL',
  udyamNumber: 'UDYAM-GJ-22-0012345',
  reverseCharge: false,
  isUsed: false,
  isActive: true,
  erpName: 'Ramesh Textiles Pvt Ltd',
  ...SYNC,
  addresses: [
    {
      id: 'e1f2a3b4-0000-4e1f-8a2b-3c4d5e6f7a21',
      addressType: 'BILLING',
      addressLine1: '42 Textile Market',
      addressLine2: 'Ring Road',
      city: 'Surat',
      state: 'Gujarat',
      stateCode: '24',
      pincode: '395002',
      country: 'India',
      isPrimary: true,
      isActive: true,
      erpName: 'Ramesh Textiles Pvt Ltd-Billing',
    },
  ],
  contacts: [
    {
      id: 'e1f2a3b4-0000-4e1f-8a2b-3c4d5e6f7a31',
      firstName: 'Ramesh',
      lastName: 'Patel',
      email: 'ramesh@textiles.in',
      phone: '+91 261 2345678',
      mobile: '9876543210',
      designation: 'Director',
      isPrimary: true,
      isActive: true,
      erpName: 'Ramesh Patel-Ramesh Textiles Pvt Ltd',
    },
  ],
  bankAccounts: [EX_SUPPLIER_BANK],
};

export const EX_CUSTOMER_BANK = {
  id: 'f1a2b3c4-0000-4f1a-8b2c-3d4e5f6a7b11',
  customerId: 'f1a2b3c4-0000-4f1a-8b2c-3d4e5f6a7b01',
  bankName: 'HDFC Bank',
  accountHolderName: 'Meera Garments Pvt Ltd',
  accountNumber: '50200098765432',
  ifsc: 'HDFC0001234',
  branch: 'Ring Road Surat',
  isDefault: true,
  isActive: true,
  erpBankAccount: 'Meera Garments Pvt Ltd - HDFC Bank',
  ...SYNC,
};

export const EX_CUSTOMER = {
  id: 'f1a2b3c4-0000-4f1a-8b2c-3d4e5f6a7b01',
  code: 'CUST-0001',
  name: 'Meera Garments Pvt Ltd',
  customerType: 'COMPANY',
  customerGroup: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e80', name: 'Wholesale' },
  territory: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e81', name: 'Gujarat' },
  gstCategory: 'REGISTERED_REGULAR',
  gstin: '24AAACR5055K1ZD',
  pan: 'AAACR5055K',
  paymentTerms: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e86', name: 'Net 30 Days', creditDays: 30 },
  creditLimit: 500000,
  isUsed: false,
  isActive: true,
  erpName: 'Meera Garments Pvt Ltd',
  ...SYNC,
  addresses: [
    {
      id: 'f1a2b3c4-0000-4f1a-8b2c-3d4e5f6a7b21',
      addressType: 'BILLING',
      title: 'Meera Garments Pvt Ltd',
      line1: '18 Textile Tower',
      line2: 'Ring Road',
      city: 'Surat',
      stateCode: '24',
      pincode: '395002',
      country: 'India',
      isPrimary: true,
      isActive: true,
      erpName: 'Meera Garments Pvt Ltd-Billing',
    },
  ],
  contacts: [
    {
      id: 'f1a2b3c4-0000-4f1a-8b2c-3d4e5f6a7b31',
      firstName: 'Meera',
      lastName: 'Shah',
      email: 'meera@garments.in',
      phone: '+91 261 2345678',
      mobile: '9876543210',
      isPrimary: true,
      isActive: true,
      erpName: 'Meera Shah-Meera Garments Pvt Ltd',
    },
  ],
  bankAccounts: [EX_CUSTOMER_BANK],
};

export const EX_PO = {
  id: '11111111-0000-4111-8111-111111111101',
  code: 'PO-0001',
  supplierId: EX_SUPPLIER.id,
  orderDate: '2026-12-16',
  status: 'DRAFT',
  totalAmount: 25000,
};

export const EX_PR = {
  id: '22222222-0000-4222-8222-222222222201',
  code: 'PR-0001',
  supplierId: EX_SUPPLIER.id,
  status: 'DRAFT',
  totalAmount: 25000,
};

export const EX_PRET = {
  id: '33333333-0000-4333-8333-333333333301',
  code: 'PRET-0001',
  supplierId: EX_SUPPLIER.id,
  status: 'DRAFT',
  totalAmount: 2500,
};

export const EX_STOCK = {
  itemId: EX_ITEM.id,
  warehouseId: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e99',
  uomId: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e81',
  lotNumber: 'LOT-001',
  qty: 90,
};

export const EX_STOCK_LEDGER = {
  id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6f01',
  postingDate: '2026-12-16',
  voucherType: 'PURCHASE_RECEIPT',
  voucherId: '22222222-0000-4222-8222-222222222201',
  item: { id: EX_ITEM.id, itemCode: 'FAB-001', itemName: 'Cotton fabric' },
  warehouse: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e99', name: 'Main warehouse' },
  uom: { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e81', name: 'Meter' },
  lotNumber: 'LOT-001',
  qtyDelta: 100,
  rate: 250,
  isReversal: false,
};

export const EX_PI = {
  id: '44444444-0000-4444-8444-444444444401',
  code: 'PINV-0001',
  supplierId: EX_SUPPLIER.id,
  billNo: 'RT/2026/001',
  subtotal: 25000,
  cgstAmount: 625,
  sgstAmount: 625,
  igstAmount: 0,
  totalAmount: 26250,
  paidAmount: 0,
  outstandingAmount: 26250,
  status: 'DRAFT',
  ...SYNC,
};

export const EX_DN = {
  id: '55555555-0000-4555-8555-555555555501',
  code: 'DN-0001',
  purchaseInvoiceId: EX_PI.id,
  subtotal: 2500,
  cgstAmount: 62.5,
  sgstAmount: 62.5,
  igstAmount: 0,
  totalAmount: 2625,
  status: 'DRAFT',
  ...SYNC,
};

export const EX_PAY = {
  id: '66666666-0000-4666-8666-666666666601',
  code: 'PAY-0001',
  supplierId: EX_SUPPLIER.id,
  modeOfPayment: 'Bank Transfer',
  amount: 23625,
  status: 'DRAFT',
  ...SYNC,
};

export const EX_SO = {
  id: '77777777-0000-4777-8777-777777777701',
  code: 'SO-0001',
  customerId: EX_CUSTOMER.id,
  orderDate: '2026-12-16',
  status: 'DRAFT',
  totalAmount: 20000,
};

export const EX_DLN = {
  id: '88888888-0000-4888-8888-888888888801',
  code: 'DLN-0001',
  customerId: EX_CUSTOMER.id,
  status: 'DRAFT',
  totalAmount: 20000,
};

export const EX_SRET = {
  id: '99999999-0000-4999-8999-999999999901',
  code: 'SRET-0001',
  customerId: EX_CUSTOMER.id,
  status: 'DRAFT',
  totalAmount: 2000,
};

export const EX_SINV = {
  id: 'aaaaaaaa-0000-4aaa-8aaa-aaaaaaaaaa01',
  code: 'SINV-0001',
  customerId: EX_CUSTOMER.id,
  subtotal: 20000,
  cgstAmount: 500,
  sgstAmount: 500,
  igstAmount: 0,
  totalAmount: 21000,
  paidAmount: 0,
  outstandingAmount: 21000,
  status: 'DRAFT',
  ...SYNC,
};

export const EX_CN = {
  id: 'bbbbbbbb-0000-4bbb-8bbb-bbbbbbbbbb01',
  code: 'CN-0001',
  salesInvoiceId: EX_SINV.id,
  subtotal: 2000,
  cgstAmount: 50,
  sgstAmount: 50,
  igstAmount: 0,
  totalAmount: 2100,
  status: 'DRAFT',
  ...SYNC,
};

export const EX_REC = {
  id: 'cccccccc-0000-4ccc-8ccc-cccccccccccc',
  code: 'REC-0001',
  customerId: EX_CUSTOMER.id,
  modeOfPayment: 'Bank Transfer',
  amount: 18900,
  status: 'DRAFT',
  ...SYNC,
};

export const EX_OUTSTANDING = {
  totalReceivable: 18900,
  totalPayable: 23625,
  receivables: [],
  payables: [],
};

export const EX_REPORT_TABLE = {
  columns: [{ label: 'Account', fieldname: 'account' }],
  result: [],
};

export const EX_GSTR1 = {
  b2b: [],
  b2c: [],
  cdnr: [],
  hsnSummary: [],
};

export const EX_GSTR3B = {
  outwardSupplies: { taxableValue: 20000, cgst: 500, sgst: 500, igst: 0 },
  eligibleItc: { cgst: 625, sgst: 625, igst: 0 },
  inwardReverseCharge: { taxableValue: 0, count: 0 },
  netTaxPayable: { cgst: -125, sgst: -125, igst: 0, total: -250 },
};
