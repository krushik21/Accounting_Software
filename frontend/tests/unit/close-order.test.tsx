import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocViewDrawer } from '@/features/trade/components/DocViewDrawer';
import { KINDS } from '@/features/trade/config';
import type { TradeDoc } from '@/features/trade/types';

const posted: string[] = [];
vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: async <T,>(p: Promise<{ data: { data: T } }>) => (await p).data.data,
  browserApiClient: {
    post: (url: string) => {
      posted.push(url);
      return Promise.resolve({ data: { data: {} } });
    },
  },
}));

afterEach(cleanup);

const kind = KINDS.purchase.find((k) => k.key === 'order')!;
const show = (status: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DocViewDrawer
        kind={kind}
        doc={{ id: 'o1', code: 'PO-1', status, items: [] } as unknown as TradeDoc}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );

describe('Closing an order', () => {
  it('offers Close on a partly received order and Open again on a closed one', async () => {
    show('PARTIALLY_RECEIVED');
    fireEvent.click(screen.getByRole('button', { name: 'Close order' }));
    await waitFor(() => expect(posted.at(-1)).toMatch(/purchase-orders\/o1\/close$/));
    cleanup();
    show('CLOSED');
    fireEvent.click(screen.getByRole('button', { name: 'Open the order again' }));
    await waitFor(() => expect(posted.at(-1)).toMatch(/purchase-orders\/o1\/reopen$/));
  });

  it('offers neither on an untouched or finished order', () => {
    show('SUBMITTED');
    expect(screen.queryByRole('button', { name: /order/i })).toBeNull();
    cleanup();
    show('RECEIVED');
    expect(screen.queryByRole('button', { name: /order/i })).toBeNull();
  });
});
