import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const urls = vi.hoisted(() => [] as string[]);

const DATA: Record<string, unknown> = {
  'reports/gst/gstr-1': { b2b: [], b2c: [], cdnr: [], hsnSummary: [] },
  'reports/gst/gstr-3b': {
    outwardSupplies: { taxableValue: 18000, cgst: 450, sgst: 450, igst: 0 },
    eligibleItc: { cgst: 625, sgst: 625, igst: 0 },
    blockedItc: { cgst: 100, sgst: 100, igst: 0 },
    inwardReverseCharge: { taxableValue: 5000, count: 2, cgst: 90, sgst: 90, igst: 0 },
    netTaxPayable: { cgst: -175, sgst: -175, igst: 0, total: -350 },
    reverseChargePayableInCash: 180,
  },
  'reports/ageing': {
    asOn: '2026-12-31',
    receivables: {
      rows: [
        {
          party: { id: 'c1', code: 'CUS-1', name: 'Shah Garments' },
          current: 1000,
          days31to60: 0,
          days61to90: 0,
          over90: 500,
          total: 1500,
        },
      ],
      totals: { current: 1000, days31to60: 0, days61to90: 0, over90: 500, total: 1500 },
    },
    payables: {
      rows: [],
      totals: { current: 0, days31to60: 0, days61to90: 0, over90: 0, total: 0 },
    },
  },
  'reports/tds': {
    summary: { tdsToDeposit: 250, tdsClaimable: 40 },
    bySection: [{ section: '194C', bills: 1, taxableValue: 25000, tdsAmount: 250 }],
    deducted: [
      {
        id: 'b1',
        code: 'PINV-0001',
        billNo: 'RT/1',
        postingDate: '2026-12-16',
        supplier: { id: 's1', code: 'SUP-1', name: 'Rathi Textiles' },
        pan: 'ABCDE1234F',
        section: '194C',
        taxableValue: 25000,
        tdsAmount: 250,
        depositDueDate: '2027-01-07',
      },
    ],
    byCustomers: [],
  },
  'reports/sales-register': {
    summary: {
      invoiceCount: 1,
      creditNoteCount: 0,
      grossSales: 21000,
      creditNotesTotal: 0,
      netSales: 21000,
    },
    invoices: [
      {
        id: 'a',
        code: 'SINV-0001',
        postingDate: '2026-12-16',
        customer: { id: 'c', code: 'C1', name: 'Shah Garments' },
        subtotal: 20000,
        cgstAmount: 500,
        sgstAmount: 500,
        igstAmount: 0,
        totalAmount: 21000,
      },
    ],
    creditNotes: [],
  },
  'reports/general-ledger': {
    columns: [{ label: 'Voucher', fieldname: 'v', fieldtype: 'Data' }],
    result: [{ v: 'SINV-0001' }],
  },
  suppliers: { suppliers: [], total: 0, page: 1, pageSize: 200 },
  customers: {
    customers: [{ id: 'c1', code: 'CUS-1', name: 'Shah Garments' }],
    total: 1,
    page: 1,
    pageSize: 200,
  },
  'reports/trial-balance': {
    columns: [
      { label: 'Account', fieldname: 'account', fieldtype: 'Data' },
      { label: 'Debit', fieldname: 'debit', fieldtype: 'Currency' },
    ],
    result: [
      { account: 'Cash', debit: 1500, indent: 1 },
      { account: '', debit: null },
    ],
  },
};

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) => {
      urls.push(url);
      const key = Object.keys(DATA).find((k) => url.startsWith(`/proxy/${k}`));
      return Promise.resolve(key ? DATA[key] : {});
    },
  },
}));

import { ReportsModule } from '@/features/reports/ReportsModule';

const renderIt = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ReportsModule />
    </QueryClientProvider>,
  );

describe('Reports screen', () => {
  afterEach(() => {
    cleanup();
    urls.length = 0;
  });

  it('opens the sales register for the current financial year and shows its rows', async () => {
    renderIt();
    expect(await screen.findByText('SINV-0001')).toBeInTheDocument();
    expect(screen.getByText('Shah Garments')).toBeInTheDocument();
    // the page also asks whether anything is still unsynced
    expect(urls.find((u) => u.includes('sales-register'))).toMatch(
      /^\/proxy\/reports\/sales-register\?fromDate=\d{4}-04-01&toDate=\d{4}-03-31&page=1&page2=1&pageSize=25$/,
    );
  });

  it('explains GSTR-3B: credit left over, reverse charge paid in cash, and the caution', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'GST' }));
    fireEvent.click(await screen.findByRole('button', { name: 'GSTR-3B (tax payable)' }));
    expect(await screen.findByText('Credit left over')).toBeInTheDocument();
    expect(screen.getByText(/Check with your CA before you file/)).toBeInTheDocument();
    expect(screen.getByText('Reverse-charge GST to pay in cash')).toBeInTheDocument();
    expect(urls.some((u) => u.startsWith('/proxy/reports/gst/gstr-3b'))).toBe(true);
  });

  it('shows an accounting-engine report from its own columns, skipping empty rows', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Books of account' }));
    expect(await screen.findByText(/Cash/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Debit' })).toHaveClass('text-right');
    expect(screen.getAllByRole('row')).toHaveLength(2); // header + one real row
  });

  it('does not call the server for a backwards date range', async () => {
    renderIt();
    await screen.findByText('SINV-0001');
    urls.length = 0;
    fireEvent.change(document.getElementById('from')!, { target: { value: '2027-05-01' } });
    expect(await screen.findByText(/Pick a start date on or before/)).toBeInTheDocument();
    expect(urls).toHaveLength(0);
  });

  it('limits the general ledger to one customer by sending the customer id', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Books of account' }));
    fireEvent.click(await screen.findByRole('button', { name: 'General ledger' }));
    await screen.findByText('SINV-0001');
    fireEvent.change(
      document.querySelector('select:has(option[value="Customer"])') as HTMLSelectElement,
      { target: { value: 'Customer' } },
    );
    await screen.findByText('Customer');
    const find = () => {
      const el = document.querySelector(
        'select:has(option[value="c1"])',
      ) as HTMLSelectElement | null;
      if (!el) throw new Error('customer list not shown yet');
      return el;
    };
    const sel = await vi.waitFor(find);
    fireEvent.change(sel, { target: { value: 'c1' } });
    await vi.waitFor(() =>
      expect(urls.some((u) => u.includes('partyType=Customer') && u.includes('partyId=c1'))).toBe(
        true,
      ),
    );
  });

  it('shows ageing buckets per customer and where the over-90 amount sits', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Ageing: how old is what is owed' }));
    expect(await screen.findByText('Shah Garments (CUS-1)')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Over 90 days' })).toHaveClass('text-right');
    expect(urls.some((u) => u.startsWith('/proxy/reports/ageing'))).toBe(true);
  });

  it('lists TDS to deposit with its due date and shows the caution', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'TDS' }));
    expect(await screen.findByText('TDS to deposit')).toBeInTheDocument();
    expect(await screen.findByText('PINV-0001')).toBeInTheDocument();
    expect(screen.getByText(/Check with your CA before you deposit/)).toBeInTheDocument();
    expect(urls.some((u) => /^\/proxy\/reports\/tds\?fromDate=/.test(u))).toBe(true);
  });
});
