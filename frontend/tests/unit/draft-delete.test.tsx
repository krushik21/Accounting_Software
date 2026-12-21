import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const deletes = vi.hoisted(() => [] as string[]);
const ROWS = [
  {
    id: 'd1',
    code: 'SINV-0002',
    status: 'DRAFT',
    syncStatus: 'SUCCESS',
    totalAmount: 3540,
    postingDate: '2026-12-21',
    customer: { id: 'c', name: 'Retail Buyer' },
  },
  {
    id: 's1',
    code: 'SINV-0001',
    status: 'SUBMITTED',
    syncStatus: 'SUCCESS',
    totalAmount: 8400,
    postingDate: '2026-12-16',
    customer: { id: 'c', name: 'Meera' },
  },
];

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) =>
      Promise.resolve(
        url.includes('/page?') ? { docs: ROWS, total: ROWS.length, page: 1, pageSize: 20 } : ROWS,
      ),
    delete: (url: string) => {
      deletes.push(url);
      return Promise.resolve({ id: 'd1', code: 'SINV-0002', status: 'DELETED' });
    },
  },
}));

import { DocList } from '@/features/trade/components/DocList';
import { KINDS } from '@/features/trade/config';

const kind = KINDS.sales.find((k) => k.key === 'invoice')!;

describe('Delete a draft invoice', () => {
  afterEach(() => {
    cleanup();
    deletes.length = 0;
  });

  it('offers Delete only on the draft, and asks before deleting', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DocList kind={kind} />
      </QueryClientProvider>,
    );
    await screen.findByText('SINV-0002');
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/Delete draft SINV-0002\?/)).toBeInTheDocument();
    expect(deletes).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    await waitFor(() => expect(deletes).toHaveLength(1));
    expect(deletes[0]).toMatch(/sales-invoices\/d1$/);
  });
});
