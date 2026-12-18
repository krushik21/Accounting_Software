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
    expect(urls[0]).toMatch(
      /^\/proxy\/reports\/sales-register\?fromDate=\d{4}-04-01&toDate=\d{4}-03-31$/,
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
});
