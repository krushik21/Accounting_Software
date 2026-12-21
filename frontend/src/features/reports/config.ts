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
  /** Shown when the report cannot be relied on blindly. */
  caution?: string;
}

export const GROUPS: { id: ReportGroup; label: string }[] = [
  { id: 'trade', label: 'Sales & Purchases' },
  { id: 'gst', label: 'GST' },
  { id: 'tds', label: 'TDS' },
  { id: 'books', label: 'Books of account' },
];

const GST_CAUTION =
  'Worked out from the invoices and notes in this app. Check with your CA before you file a return.';

export const REPORTS: ReportDef[] = [
  {
    id: 'sales-register',
    group: 'trade',
    title: 'Sales register',
    path: 'sales-register',
    dates: true,
    about:
      'Every sales invoice and credit note in the period, with the GST on each. Net sales = invoices minus credit notes.',
  },
  {
    id: 'purchase-register',
    group: 'trade',
    title: 'Purchase register',
    path: 'purchase-register',
    dates: true,
    about: 'Every supplier bill and debit note in the period, with the GST and TDS on each.',
  },
  {
    id: 'party-outstanding',
    group: 'trade',
    title: 'Money to receive / to pay',
    path: 'party-outstanding',
    dates: false,
    about:
      'Invoices not fully paid yet: what customers owe you, and what you owe suppliers, as of today.',
  },
  {
    id: 'ageing',
    group: 'trade',
    title: 'Ageing: how old is what is owed',
    path: 'ageing',
    dates: false,
    about:
      'The same unpaid invoices as above, grouped by how many days old they are (0–30, 31–60, 61–90, over 90). Old amounts are the ones to chase first, or to pay before the supplier asks.',
  },
  {
    id: 'tds',
    group: 'tds',
    title: 'TDS to deposit and to claim',
    path: 'tds',
    dates: true,
    caution:
      'The deposit dates assume the 7th of the next month (30 April for March). Check with your CA before you deposit or file.',
    about:
      'TDS is tax you hold back from a supplier and must deposit with the government, and tax your customers hold back from you, which you claim as credit. This lists both for the period.',
  },
  {
    id: 'gstr-1',
    group: 'gst',
    title: 'GSTR-1 (sales return)',
    path: 'gst/gstr-1',
    dates: true,
    caution: GST_CAUTION,
    about:
      'The details of your sales that you report to the government each month or quarter: sales to GST-registered buyers (B2B), to everyone else (B2C), credit notes and the HSN summary.',
  },
  {
    id: 'gstr-3b',
    group: 'gst',
    title: 'GSTR-3B (tax payable)',
    path: 'gst/gstr-3b',
    dates: true,
    caution: GST_CAUTION,
    about:
      'The summary return: GST you collected on sales, minus the GST you paid on purchases that you may claim back (input credit), gives what you pay.',
  },
  {
    id: 'hsn-summary',
    group: 'gst',
    title: 'HSN summary',
    path: 'gst/hsn-summary',
    dates: true,
    caution: GST_CAUTION,
    about:
      'Quantity, value and GST grouped by HSN code (the product tax code), for sales and for purchases.',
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
];
