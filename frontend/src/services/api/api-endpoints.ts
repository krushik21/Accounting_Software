export const API_ENDPOINTS = {
  SESSION: {
    LOGIN: '/session/login',
    LOGOUT: '/session/logout',
    REFRESH: '/session/refresh',
    ME: '/session/me',
  },
  COMPANIES: {
    BASE: '/proxy/companies',
    CURRENT: '/proxy/companies/current',
    RETRY_SYNC: '/proxy/companies/current/retry-sync',
  },
  MASTERS: {
    BASE: '/proxy/masters',
    READINESS: '/proxy/masters/readiness',
    BANK_ACCOUNTS: '/proxy/masters/bank-accounts',
    BANK_ACCOUNT_BY_ID: (id: string) => `/proxy/masters/bank-accounts/${id}`,
    BANK_ACCOUNT_RETRY_SYNC: (id: string) => `/proxy/masters/bank-accounts/${id}/retry-sync`,
    PAYMENT_TERMS: '/proxy/masters/payment-terms',
    PAYMENT_TERMS_BY_ID: (id: string) => `/proxy/masters/payment-terms/${id}`,
    PAYMENT_TERMS_RETRY_SYNC: (id: string) => `/proxy/masters/payment-terms/${id}/retry-sync`,
    SETTINGS: '/proxy/masters/settings',
    SETTINGS_RETRY_SYNC: '/proxy/masters/settings/retry-sync',
    SETTINGS_PRINT_IMAGE: (kind: 'logo' | 'signature') =>
      `/proxy/masters/settings/print-images/${kind}`,
    IMPORT_DEFAULTS: '/proxy/masters/lists/import-defaults',
    LISTS: (type: string) => `/proxy/masters/lists/${type}`,
    LIST_ENTRY_BY_ID: (type: string, id: string) => `/proxy/masters/lists/${type}/${id}`,
    LIST_ENTRY_RETRY_SYNC: (type: string, id: string) =>
      `/proxy/masters/lists/${type}/${id}/retry-sync`,
  },
  ITEMS: {
    BASE: '/proxy/items',
    BY_ID: (id: string) => `/proxy/items/${id}`,
  },
  SUPPLIERS: {
    BASE: '/proxy/suppliers',
    BY_ID: (id: string) => `/proxy/suppliers/${id}`,
  },
  CUSTOMERS: {
    BASE: '/proxy/customers',
    BY_ID: (id: string) => `/proxy/customers/${id}`,
  },
  PURCHASE: {
    ORDERS: '/proxy/purchase/orders',
    RECEIPTS: '/proxy/purchase/receipts',
    INVOICES: '/proxy/purchase/invoices',
    DEBIT_NOTES: '/proxy/purchase/debit-notes',
  },
  SALES: {
    ORDERS: '/proxy/sales/orders',
    DELIVERY_NOTES: '/proxy/sales/delivery-notes',
    INVOICES: '/proxy/sales/invoices',
    CREDIT_NOTES: '/proxy/sales/credit-notes',
  },
  REPORTS: {
    PURCHASE_REGISTER: '/proxy/reports/purchase-register',
    SALES_REGISTER: '/proxy/reports/sales-register',
    PARTY_OUTSTANDING: '/proxy/reports/party-outstanding',
    STOCK_SUMMARY: '/proxy/reports/stock-summary',
    TRIAL_BALANCE: '/proxy/reports/trial-balance',
    PROFIT_AND_LOSS: '/proxy/reports/profit-and-loss',
    BALANCE_SHEET: '/proxy/reports/balance-sheet',
    GENERAL_LEDGER: '/proxy/reports/general-ledger',
    GSTR1: '/proxy/reports/gstr-1',
    GSTR3B: '/proxy/reports/gstr-3b',
  },
} as const;
