import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardOverview } from '@/features/dashboard/components/DashboardOverview';
import { ApiClientError } from '@/services/api/api-error';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/api/client/browser-api-client', () => ({
  browserApiClient: { get },
  unwrapApiResponse: (p: Promise<unknown>) => p,
}));
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: () => null,
  Bar: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const party = { id: 'p', code: 'C1', name: 'Arvind Textiles' };
const row = {
  id: 'i1',
  code: 'SINV-0001',
  postingDate: '2026-12-10',
  customer: party,
  subtotal: 1000,
  cgstAmount: 0,
  sgstAmount: 0,
  igstAmount: 0,
  totalAmount: 1180,
  outstandingAmount: 500,
};

describe('Dashboard', () => {
  beforeEach(() => {
    get.mockImplementation((url: string) => {
      if (url.includes('sales-register'))
        return Promise.resolve({ summary: { netSales: 1180 }, invoices: [row] });
      if (url.includes('purchase-register')) return Promise.resolve({ summary: {}, invoices: [] });
      if (url.includes('party-outstanding'))
        return Promise.resolve({
          totalReceivable: 500,
          totalPayable: 0,
          receivables: [],
          payables: [],
        });
      // Only the real address answers; any other one is a missing route, as on the server.
      if (url.includes('/proxy/reports/gst/gstr-3b'))
        return Promise.resolve({ netTaxPayable: { cgst: 0, sgst: 0, igst: 0, total: 90 } });
      return Promise.reject(
        new ApiClientError({
          message: 'This part of the app needs a newer version of the server.',
          status: 404,
          code: 'NOT_FOUND',
        }),
      );
    });
  });
  afterEach(() => {
    cleanup();
    get.mockReset();
  });

  it('shows real figures from the reports, not sample data', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DashboardOverview />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('SINV-0001')).toBeInTheDocument();
    expect(screen.getByText('Arvind Textiles')).toBeInTheDocument();
    expect(screen.getByText('Customers owe you')).toBeInTheDocument();
    // The GST box asks for the report at its real address, so the page loads without an error.
    expect(screen.getByText('GST to pay this month')).toBeInTheDocument();
    expect(screen.queryByText('Unable to load data')).not.toBeInTheDocument();
    expect(screen.queryByText(/Sample preview/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Surat Yarn Mills/)).not.toBeInTheDocument();
  });
});
