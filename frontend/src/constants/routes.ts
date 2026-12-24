export const APP_ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  DASHBOARD: '/dashboard',
  /** Pick, add or switch company (shown right after sign-in). */
  COMPANIES: '/companies',
  /** Settings of the company being worked in. */
  COMPANY: '/company',
  MASTERS: '/masters',
  CUSTOMERS: '/customers',
  CUSTOMERS_CREATE: '/customers/create',
  SUPPLIERS: '/suppliers',
  ITEMS: '/items',
  PURCHASES: '/purchases',
  SALES: '/sales',
  INVENTORY: '/inventory',
  OPENING: '/opening-balances',
  ACCOUNTS: '/accounts',
  JOURNALS: '/journals',
  REPORTS: '/reports',
} as const;
