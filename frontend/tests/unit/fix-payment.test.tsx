import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KINDS } from '@/features/trade/config';
import { DocList } from '@/features/trade/components/DocList';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('@/services/api/client/browser-api-client', () => ({
  browserApiClient: api,
  unwrapApiResponse: (p: Promise<unknown>) => p,
}));

const receipt = {
  id: 'r4',
  code: 'REC-0004',
  status: 'SUBMITTED',
  syncStatus: 'FAILED',
  syncError:
    'ENGINE_VALIDATION_ERROR: A bank, cheque or UPI payment needs a reference number and its date.',
  customer: { id: 'c', code: 'CUST-0001', name: 'Meera Garments' },
  totalAmount: 1000,
  amount: 1000,
  postingDate: '2026-12-21',
  modeOfPayment: 'Bank Transfer',
  bankAccountId: 'b1',
  referenceNo: null,
  referenceDate: null,
};
const bank = { id: 'b1', accountName: 'HDFC Main', bankName: 'HDFC Bank', isActive: true };

function renderIt() {
  const kind = KINDS.sales.find((k) => k.key === 'payment')!;
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DocList kind={kind} />
    </QueryClientProvider>,
  );
}

describe('A refused receipt can be corrected', () => {
  afterEach(() => {
    cleanup();
    Object.values(api).forEach((m) => m.mockReset());
  });

  it('shows the reason on the row, asks for the missing reference, and sends the correction', async () => {
    api.get.mockImplementation((url: string) => {
      if (url.includes('/page?'))
        return Promise.resolve({ docs: [receipt], total: 1, page: 1, pageSize: 20 });
      if (url.includes('bank-accounts')) return Promise.resolve([bank]);
      if (url.includes('/items'))
        return Promise.resolve({ items: [], total: 0, page: 1, pageSize: 50 });
      if (url.includes('/customers') || url.includes('/suppliers'))
        return Promise.resolve({ customers: [], suppliers: [], total: 0, page: 1, pageSize: 50 });
      return Promise.resolve([]);
    });
    api.put.mockResolvedValue({ ...receipt, syncStatus: 'PENDING' });
    renderIt();

    // The reason is on the row itself, in plain words (no code).
    expect(
      await screen.findByText(
        'A bank, cheque or UPI payment needs a reference number and its date.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ENGINE_VALIDATION_ERROR/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Correct' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Correct and send again' }));
    expect(
      await screen.findAllByText('Enter the cheque number, UTR or UPI reference'),
    ).not.toHaveLength(0);
    expect(api.put).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Reference no\./), { target: { value: 'UTR-778899' } });
    fireEvent.change(screen.getByLabelText(/Reference date/), { target: { value: '2026-12-21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Correct and send again' }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/proxy/customer-payments/r4/details', {
        modeOfPayment: 'Bank Transfer',
        bankAccountId: 'b1',
        referenceNo: 'UTR-778899',
        referenceDate: '2026-12-21',
      }),
    );
  });
});
