export type ReportGroup = 'trade' | 'gst' | 'tds' | 'books';

export interface ReportDef {
  id: string;
  group: ReportGroup;
  title: string;
  /** What it is, in plain words, for someone who is not an accountant. */
  about: string;
  path: string;
  /** Shows the From / To dates. */
  dates: boolean;
  /** A monthly return: one month is picked in place of the dates. */
  month?: boolean;
  /** Shown when the report cannot be relied on blindly. */
  caution?: string;
}

export const GROUPS: { id: ReportGroup; label: string }[] = [
  { id: 'trade', label: 'Sales & Purchases' },
  { id: 'gst', label: 'GST' },
  { id: 'tds', label: 'TDS' },
  { id: 'books', label: 'Books of account' },
];


const BOOKS_NOTE =
  'Comes from the accounting books: a document that is still waiting to sync, or failed, is not in it.';
const GST_BOOKS_CAUTION =
  'Comes from the accounting books. Compare it with GSTR-1 / GSTR-3B here and check with your CA before you file.';

const DUES_NOTE =
  'Comes from the accounting books, which round each invoice to whole rupees. A document still waiting to sync, or failed, is not in it.';

export const REPORTS: ReportDef[] = [
  {
    id: 'sales-register',
    group: 'trade',
    title: 'Sales register',
    path: 'erp/sales-register',
    dates: true,
    caution: BOOKS_NOTE,
    about:
      'Every sales invoice and credit note in the period with its GST, from the accounting books.',
  },
  {
    id: 'purchase-register',
    group: 'trade',
    title: 'Purchase register',
    path: 'erp/purchase-register',
    dates: true,
    caution: BOOKS_NOTE,
    about:
      'Every supplier bill and debit note in the period with its GST, from the accounting books.',
  },
  {
    id: 'receivables',
    group: 'trade',
    title: 'Money to receive',
    path: 'erp/receivables',
    dates: false,
    caution: DUES_NOTE,
    about:
      'Each customer invoice not fully paid: what is still owed to you as of today, and how old it is.',
  },
  {
    id: 'payables',
    group: 'trade',
    title: 'Money to pay',
    path: 'erp/payables',
    dates: false,
    caution: DUES_NOTE,
    about:
      'Each supplier bill not fully paid: what you still owe as of today, and how old it is.',
  },
  {
    id: 'receivables-ageing',
    group: 'trade',
    title: 'Ageing: customers',
    path: 'erp/receivables-ageing',
    dates: false,
    caution: DUES_NOTE,
    about:
      'What each customer owes, grouped by how many days old it is (0–30, 31–60, 61–90, over 90).',
  },
  {
    id: 'payables-ageing',
    group: 'trade',
    title: 'Ageing: suppliers',
    path: 'erp/payables-ageing',
    dates: false,
    caution: DUES_NOTE,
    about:
      'What you owe each supplier, grouped by how many days old it is (0–30, 31–60, 61–90, over 90).',
  },
  {
    id: 'tds',
    group: 'tds',
    title: 'TDS to deposit and to claim',
    path: 'tds',
    dates: true,
    caution:
      'Comes from the accounting books: a document that is still waiting to sync, or failed, is not in it. The deposit dates assume the 7th of the next month (30 April for March). Check with your CA before you deposit or file.',
    about:
      'TDS is tax you hold back from a supplier and must deposit with the government, and tax your customers hold back from you, which you claim as credit. This lists both for the period.',
  },
  {
    id: 'gstr-1',
    group: 'gst',
    title: 'GSTR-1 (sales return)',
    path: 'gst/gstr-1',
    dates: true,
    caution:
      'Comes from the accounting books: a document that is still waiting to sync, or failed, is not in it. The list of document numbers used is not included. Check with your CA before you file.',
    about:
      'The details of your sales that you report to the government each month or quarter: sales to GST-registered buyers (B2B), to everyone else (B2C), credit notes and the HSN summary.',
  },
  {
    id: 'gstr-3b',
    group: 'gst',
    title: 'GSTR-3B (tax payable)',
    path: 'gst/gstr-3b',
    dates: false,
    month: true,
    about:
      'The GST to pay for one month: tax on sales less the input credit, worked out by the accounting books.',
    caution:
      'Comes from the accounting books: a document that is still waiting to sync, or failed, is not in it. Check with your CA before you pay or file.',
  },
  {
    id: 'gst-hsn-outward',
    group: 'gst',
    title: 'HSN summary of sales',
    path: 'erp/gst-hsn-outward',
    dates: true,
    caution: GST_BOOKS_CAUTION,
    about:
      'Quantity, value and GST of what you sold, grouped by HSN code, net of credit notes, from the accounting books.',
  },
  {
    id: 'trial-balance',
    group: 'books',
    title: 'Trial balance',
    path: 'trial-balance',
    dates: true,
    about:
      'Every account with its debit and credit totals. If the books are right, the two totals match.',
  },
  {
    id: 'profit-and-loss',
    group: 'books',
    title: 'Profit and loss',
    path: 'profit-and-loss',
    dates: true,
    about: 'Income minus expenses for the period: did the business make a profit?',
  },
  {
    id: 'balance-sheet',
    group: 'books',
    title: 'Balance sheet',
    path: 'balance-sheet',
    dates: true,
    about:
      'What the business owns (assets) against what it owes and the owner\u2019s share, on the end date.',
  },
  {
    id: 'general-ledger',
    group: 'books',
    title: 'General ledger',
    path: 'general-ledger',
    dates: true,
    about: 'Every accounting entry, account by account, for the period.',
  },
  {
    id: 'item-sales-register',
    group: 'trade',
    title: 'Item-wise sales',
    path: 'erp/item-sales-register',
    dates: true,
    caution: BOOKS_NOTE,
    about:
      'Every item line on your sales invoices, with its rate, amount and tax, from the accounting books.',
  },
  {
    id: 'item-purchase-register',
    group: 'trade',
    title: 'Item-wise purchases',
    path: 'erp/item-purchase-register',
    dates: true,
    caution: BOOKS_NOTE,
    about:
      'Every item line on your supplier bills, with its rate, amount and tax, from the accounting books.',
  },
  {
    id: 'gst-sales-register',
    group: 'gst',
    title: 'GST sales register',
    path: 'erp/gst-sales-register',
    dates: true,
    caution: GST_BOOKS_CAUTION,
    about:
      'Your sales line by line as the accounting books see them for GST: GSTIN, place of supply, HSN, taxable value and tax.',
  },
  {
    id: 'gst-purchase-register',
    group: 'gst',
    title: 'GST purchase register',
    path: 'erp/gst-purchase-register',
    dates: true,
    caution: GST_BOOKS_CAUTION,
    about:
      'Your purchases line by line with the GST you may claim back (input credit), from the accounting books.',
  },
  {
    id: 'gst-hsn-inward',
    group: 'gst',
    title: 'HSN summary of purchases',
    path: 'erp/gst-hsn-inward',
    dates: true,
    caution: GST_BOOKS_CAUTION,
    about:
      'Quantity, value and GST of what you bought, grouped by HSN code, from the accounting books.',
  },
  {
    id: 'gst-balance',
    group: 'gst',
    title: 'GST account balances',
    path: 'erp/gst-balance',
    dates: true,
    caution: GST_BOOKS_CAUTION,
    about:
      'What is in each GST account: input credit you hold and tax you owe, at the start and end of the period.',
  },
  {
    id: 'day-book',
    group: 'books',
    title: 'Day book',
    path: 'erp/day-book',
    dates: true,
    about:
      'Every accounting entry in date order: what was recorded on each day.',
  },
  {
    id: 'cash-flow',
    group: 'books',
    title: 'Cash flow',
    path: 'erp/cash-flow',
    dates: true,
    about:
      'Where money came from and where it went: day-to-day business, assets bought or sold, and loans or capital.',
  },
  {
    id: 'customer-ledger-summary',
    group: 'books',
    title: 'Customer balances',
    path: 'erp/customer-ledger-summary',
    dates: true,
    about:
      'For each customer: balance at the start, invoiced, paid, returned and still owed.',
  },
  {
    id: 'supplier-ledger-summary',
    group: 'books',
    title: 'Supplier balances',
    path: 'erp/supplier-ledger-summary',
    dates: true,
    about:
      'For each supplier: balance at the start, billed, paid, returned and still to pay.',
  },
];
