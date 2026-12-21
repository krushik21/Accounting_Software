import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const DATA: Record<string, unknown> = {
  'stock/balance': [
    { itemId: 'i1', warehouseId: 'w1', uomId: 'u1', lotNumber: null, qty: 90 },
    { itemId: 'i2', warehouseId: 'w1', uomId: 'u1', lotNumber: null, qty: 0 },
    { itemId: 'i3', warehouseId: 'w1', uomId: 'u1', lotNumber: 'L9', qty: -4 },
  ],
  'stock/ledger': [
    {
      id: 'e2',
      postingDate: '2026-12-16',
      voucherType: 'PURCHASE_RETURN',
      item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton' },
      warehouse: { id: 'w1', name: 'Main' },
      uom: { id: 'u1', name: 'Meter' },
      lotNumber: null,
      qtyDelta: -10,
      isReversal: false,
    },
    {
      id: 'e1',
      postingDate: '2026-12-16',
      voucherType: 'PURCHASE_RECEIPT',
      item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton' },
      warehouse: { id: 'w1', name: 'Main' },
      uom: { id: 'u1', name: 'Meter' },
      lotNumber: null,
      qtyDelta: 100,
      isReversal: true,
    },
  ],
  items: {
    items: ['i1', 'i2', 'i3'].map((id, n) => ({
      id,
      itemCode: `FAB-${n + 1}`,
      itemName: ['Cotton', 'Silk', 'Linen'][n],
      isActive: true,
    })),
    total: 3,
    page: 1,
    pageSize: 200,
  },
  'masters/lists/WAREHOUSE': [{ id: 'w1', name: 'Main', isActive: true }],
  'masters/lists/UOM': [{ id: 'u1', name: 'Meter', isActive: true }],
  'masters/settings': { negativeStockAllowed: true },
};

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) => {
      const key = Object.keys(DATA).find((k) => url.includes(`/proxy/${k}`));
      return Promise.resolve(key ? DATA[key] : []);
    },
  },
}));

import { StockModule } from '@/features/stock/StockModule';

const renderIt = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StockModule />
    </QueryClientProvider>,
  );

describe('Inventory screen', () => {
  afterEach(cleanup);

  it('shows stock per item, hides zero rows, and marks negative stock', async () => {
    renderIt();
    expect(await screen.findByText('FAB-1 · Cotton')).toBeInTheDocument();
    expect(screen.queryByText('FAB-2 · Silk')).not.toBeInTheDocument();
    expect(screen.getByText(/-4 Meter/)).toHaveClass('text-red-600');
    expect(screen.getByText(/Negative stock is allowed/)).toBeInTheDocument();
  });

  it('lists movements with their plain-words names and cancelled ones flagged', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Movements' }));
    expect(await screen.findByText('Purchase return')).toBeInTheDocument();
    expect(screen.getByText('+100 Meter')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });
});
