import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  get: [] as string[],
  post: [] as { url: string; body: unknown }[],
}));

const DATA: Record<string, unknown> = {
  'masters/lists/WAREHOUSE': [
    { id: 'wh1', name: 'Main godown', listType: 'WAREHOUSE', isActive: true, syncStatus: 'SYNCED' },
  ],
  'purchase-orders': [
    {
      id: 'po1',
      code: 'PO-0001',
      status: 'DRAFT',
      orderDate: '2026-12-16',
      totalAmount: 25000,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [],
    },
    {
      id: 'po-billed',
      code: 'PO-BILLED',
      status: 'SUBMITTED',
      orderDate: '2026-12-16',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'po-billed-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          receivedQty: '10',
          billedQty: '10',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
    {
      id: 'po-open',
      code: 'PO-OPEN',
      status: 'SUBMITTED',
      orderDate: '2026-12-16',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'po-open-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          receivedQty: '10',
          billedQty: '4',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
    {
      id: 'po-new1',
      code: 'PO-NEW1',
      status: 'SUBMITTED',
      orderDate: '2026-12-11',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'po-new1-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          receivedQty: '0',
          billedQty: '0',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
    {
      id: 'po-new2',
      code: 'PO-NEW2',
      status: 'SUBMITTED',
      orderDate: '2026-12-12',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'po-new2-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          receivedQty: '0',
          billedQty: '0',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
  ],
  'purchase-receipts': [
    {
      id: 'pr-ret',
      code: 'PR-RET',
      status: 'SUBMITTED',
      receiptDate: '2026-12-12',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'pr-ret-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '500.000',
          billedQty: '400.000',
          returnedQty: '100.000',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
    {
      id: 'pr1',
      code: 'PR-0001',
      status: 'SUBMITTED',
      receiptDate: '2026-12-11',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'pr1-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          billedQty: '0',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
    {
      id: 'pr2',
      code: 'PR-0002',
      status: 'SUBMITTED',
      receiptDate: '2026-12-12',
      totalAmount: 1,
      supplier: { id: 's1', name: 'Rathi Textiles', code: 'SUP-1' },
      items: [
        {
          id: 'pr2-l',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          billedQty: '0',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
  ],
  'purchase-invoices': [],
  'sales-invoices': [
    {
      id: 'si0',
      code: 'SINV-0000',
      status: 'SUBMITTED',
      postingDate: '2026-12-05',
      totalAmount: 800,
      outstandingAmount: 800,
      customer: { id: 'c1', name: 'Shah Garments', code: 'CUS-1' },
      items: [],
    },
    {
      id: 'si1',
      code: 'SINV-0001',
      status: 'SUBMITTED',
      postingDate: '2026-12-10',
      totalAmount: 1000,
      outstandingAmount: 1000,
      customer: { id: 'c1', name: 'Shah Garments', code: 'CUS-1' },
      items: [
        {
          id: 'sil1',
          itemId: 'i1',
          uomId: 'u1',
          qty: '10',
          creditedQty: '2',
          rate: '100',
          item: { id: 'i1', itemCode: 'FAB-1', itemName: 'Cotton fabric' },
          uom: { id: 'u1', name: 'Meter' },
        },
      ],
    },
  ],
  customers: {
    customers: [{ id: 'c1', code: 'CUS-1', name: 'Shah Garments' }],
    total: 1,
    page: 1,
    pageSize: 200,
  },
  suppliers: {
    suppliers: [{ id: 's1', code: 'SUP-1', name: 'Rathi Textiles' }],
    total: 1,
    page: 1,
    pageSize: 200,
  },
  items: {
    items: [
      {
        id: 'i1',
        itemCode: 'FAB-1',
        itemName: 'Cotton fabric',
        isActive: true,
        stockUom: { id: 'u1', name: 'Meter' },
        standardBuyingRate: 100,
        standardSellingRate: 120,
        trackLots: false,
      },
    ],
    total: 1,
    page: 1,
    pageSize: 200,
  },
};

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) => {
      calls.get.push(url);
      const key = Object.keys(DATA).find((k) => url.includes(`/proxy/${k}`));
      const rows = key ? DATA[key] : [];
      // The lists ask for one page at a time: `/page?page=1&pageSize=20`.
      if (url.includes('/page?'))
        return Promise.resolve({
          docs: rows,
          total: (rows as unknown[]).length,
          page: 1,
          pageSize: 20,
        });
      return Promise.resolve(rows);
    },
    post: (url: string, body: unknown) => {
      calls.post.push({ url, body });
      if (url.endsWith('/submit'))
        return Promise.reject(
          new Error('Insufficient stock for delivery (available: 0, requested: 5)'),
        );
      return Promise.resolve({ id: 'new', code: 'PO-0002', status: 'DRAFT' });
    },
  },
}));

import { TradeModule } from '@/features/trade';

function renderModule(side: 'purchase' | 'sales') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TradeModule side={side} />
    </QueryClientProvider>,
  );
}

describe('Purchases screen', () => {
  beforeEach(() => {
    calls.get.length = 0;
    calls.post.length = 0;
  });
  afterEach(cleanup);

  it('lists purchase orders and switches to bills', async () => {
    renderModule('purchase');
    expect(await screen.findByText('PO-0001')).toBeInTheDocument();
    expect(screen.getAllByText(/Rathi Textiles/)[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bills' }));
    await waitFor(() =>
      expect(calls.get.some((u) => u.includes('/proxy/purchase-invoices'))).toBe(true),
    );
  });

  it('shows Partly returned and Billed on a receipt that had goods sent back', async () => {
    renderModule('purchase');
    fireEvent.click(await screen.findByRole('button', { name: 'Receipts' }));
    const row = (await screen.findByText('PR-RET')).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('Partly returned');
    expect(row).toHaveTextContent('Billed');
    expect(row).not.toHaveTextContent('Partly billed');
  });

  it('offers Edit on a draft order and opens the form with its number', async () => {
    renderModule('purchase');
    const row = (await screen.findByText('PO-0001')).closest('tr') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    expect(await screen.findByText('Edit purchase order PO-0001')).toBeInTheDocument();
    // a submitted order has no Edit button
    const sent = (await screen.findByText('PO-OPEN')).closest('tr') as HTMLElement;
    expect(within(sent).queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('asks the server for one page at a time and searches on the server', async () => {
    renderModule('purchase');
    await screen.findByText('PO-0001');
    expect(calls.get).toContain('/proxy/purchase-orders/page?page=1&pageSize=20');
    fireEvent.change(screen.getByPlaceholderText('Search number or name'), {
      target: { value: 'rathi' },
    });
    await waitFor(() =>
      expect(calls.get).toContain('/proxy/purchase-orders/page?page=1&pageSize=20&search=rathi'),
    );
    fireEvent.change(document.querySelector('select:has(option[value="DRAFT"])')!, {
      target: { value: 'DRAFT' },
    });
    await waitFor(() =>
      expect(calls.get.some((u) => u.includes('search=rathi&status=DRAFT'))).toBe(true),
    );
  });

  it('does not save an empty order and shows what is missing', async () => {
    renderModule('purchase');
    await screen.findByText('PO-0001');
    fireEvent.click(screen.getByRole('button', { name: /New purchase order/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save as draft' }));
    // The reason shows under the field AND in the list above the buttons; never as a toast.
    expect((await screen.findAllByText('Select a supplier')).length).toBe(2);
    expect(screen.getByText(/to fix before saving/)).toBeInTheDocument();
    expect(screen.queryByText(/The form is not saved yet/)).not.toBeInTheDocument();
    expect(screen.getByText('Select an item')).toBeInTheDocument();
    expect(calls.post).toHaveLength(0);
  });

  it('saves a purchase order with the chosen supplier, item, quantity and rate', async () => {
    renderModule('purchase');
    await screen.findByText('PO-0001');
    fireEvent.click(screen.getByRole('button', { name: /New purchase order/i }));
    await screen.findByRole('button', { name: 'Save as draft' });
    const pick = (hasOption: string) =>
      document.querySelector(
        `select:has(option[value="${hasOption}"])`,
      ) as HTMLSelectElement | null;
    await waitFor(() => expect(pick('s1')).not.toBeNull());
    fireEvent.change(pick('s1')!, { target: { value: 's1' } });
    await waitFor(() => expect(pick('i1')).not.toBeNull());
    fireEvent.change(pick('i1')!, { target: { value: 'i1' } });
    fireEvent.change(document.querySelector('input[aria-label="Quantity"]')!, {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await waitFor(() => expect(calls.post).toHaveLength(1));
    expect(calls.post[0]!.url).toBe('/proxy/purchase-orders');
    expect(calls.post[0]!.body).toMatchObject({
      supplierId: 's1',
      items: [{ itemId: 'i1', uomId: 'u1', qty: 5, rate: 100 }],
    });
  });
});

describe('Sales screen', () => {
  beforeEach(() => {
    calls.get.length = 0;
    calls.post.length = 0;
  });
  afterEach(cleanup);

  const pick = (hasOption: string) =>
    document.querySelector(`select:has(option[value="${hasOption}"])`) as HTMLSelectElement | null;

  it('records a customer receipt split across an invoice, with the TDS the customer deducted', async () => {
    renderModule('sales');
    fireEvent.click(await screen.findByRole('button', { name: 'Receipts' }));
    fireEvent.click(await screen.findByRole('button', { name: /New customer receipt/i }));
    await waitFor(() => expect(pick('c1')).not.toBeNull());
    fireEvent.change(pick('c1')!, { target: { value: 'c1' } });
    fireEvent.change(await screen.findByLabelText('Amount for SINV-0001'), {
      target: { value: '400' },
    });
    fireEvent.change(screen.getByLabelText('TDS deducted on SINV-0001'), {
      target: { value: '50' },
    });
    fireEvent.change(pick('Bank Transfer')!, { target: { value: 'Cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await waitFor(() => expect(calls.post).toHaveLength(1));
    expect(calls.post[0]!.url).toBe('/proxy/customer-payments');
    expect(calls.post[0]!.body).toMatchObject({
      customerId: 'c1',
      modeOfPayment: 'Cash',
      amount: 400,
      allocations: [{ salesInvoiceId: 'si1', allocatedAmount: 400, tdsAmount: 50 }],
    });
  });

  it('refuses a receipt larger than what the invoice still owes', async () => {
    renderModule('sales');
    fireEvent.click(await screen.findByRole('button', { name: 'Receipts' }));
    fireEvent.click(await screen.findByRole('button', { name: /New customer receipt/i }));
    await waitFor(() => expect(pick('c1')).not.toBeNull());
    fireEvent.change(pick('c1')!, { target: { value: 'c1' } });
    fireEvent.change(await screen.findByLabelText('Amount for SINV-0001'), {
      target: { value: '1200' },
    });
    fireEvent.change(pick('Bank Transfer')!, { target: { value: 'Cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect((await screen.findAllByText(/More than the/)).length).toBeGreaterThan(0);
    expect(calls.post).toHaveLength(0);
  });

  it('issues a credit note only for what can still be credited', async () => {
    renderModule('sales');
    fireEvent.click(await screen.findByRole('button', { name: 'Credit notes' }));
    fireEvent.click(await screen.findByRole('button', { name: /New credit note/i }));
    await waitFor(() => expect(pick('si1')).not.toBeNull());
    fireEvent.change(pick('si1')!, { target: { value: 'si1' } });
    const qty = await screen.findByLabelText('Quantity for Cotton fabric');
    fireEvent.change(qty, { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect((await screen.findAllByText('Only 8 can still be adjusted')).length).toBeGreaterThan(0);
    fireEvent.change(qty, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await waitFor(() => expect(calls.post).toHaveLength(1));
    expect(calls.post[0]!.url).toBe('/proxy/credit-notes');
    expect(calls.post[0]!.body).toMatchObject({
      salesInvoiceId: 'si1',
      items: [{ siItemId: 'sil1', qty: 3 }],
    });
  });
});

describe('Purchase bill form', () => {
  afterEach(cleanup);

  it('lists only orders that still have something to bill', async () => {
    renderModule('purchase');
    fireEvent.click(await screen.findByRole('button', { name: 'Bills' }));
    fireEvent.click(await screen.findByRole('button', { name: /New purchase bill/i }));
    // nothing is listed (or fetched) until a supplier is chosen
    expect(screen.queryByRole('checkbox', { name: /PO-OPEN/ })).toBeNull();
    expect(screen.getAllByText('Select the party first.').length).toBeGreaterThan(0);
    const sel = () =>
      document.querySelector('select:has(option[value="s1"])') as HTMLSelectElement | null;
    await vi.waitFor(() => {
      if (!sel()) throw new Error('suppliers not loaded');
    });
    fireEvent.change(sel()!, { target: { value: 's1' } });
    expect(await screen.findByRole('checkbox', { name: /PO-OPEN/ })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /PO-BILLED/ })).toBeNull();
  });
});

describe('Bill from several receipts', () => {
  afterEach(cleanup);
  const pick = (hasOption: string) =>
    document.querySelector(`select:has(option[value="${hasOption}"])`) as HTMLSelectElement | null;

  it('copies the lines of every ticked receipt into one bill, each tied to its own receipt line', async () => {
    calls.post.length = 0;
    renderModule('purchase');
    fireEvent.click(await screen.findByRole('button', { name: 'Bills' }));
    fireEvent.click(await screen.findByRole('button', { name: /New purchase bill/i }));
    await vi.waitFor(() => {
      if (!pick('s1')) throw new Error('suppliers not loaded');
    });
    fireEvent.change(pick('s1')!, { target: { value: 's1' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: /PR-0001/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /PR-0002/ }));
    await vi.waitFor(() =>
      expect(document.querySelectorAll('input[aria-label="Quantity"]')).toHaveLength(2),
    );
    fireEvent.change(document.getElementById('billNo')!, { target: { value: 'RT/77' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await vi.waitFor(() => expect(calls.post).toHaveLength(1));
    const body = calls.post[0]!.body as {
      items: { prItemId: string; qty: number }[];
      purchaseReceiptId?: string;
    };
    expect(body.items.map((l) => [l.prItemId, l.qty])).toEqual([
      ['pr1-l', 10],
      ['pr2-l', 10],
    ]);
    expect(body.purchaseReceiptId).toBeUndefined();
  });
});

describe('Spreading a receipt over invoices', () => {
  afterEach(cleanup);
  const pick = (hasOption: string) =>
    document.querySelector(`select:has(option[value="${hasOption}"])`) as HTMLSelectElement | null;

  it('pays the oldest invoice in full and part-pays the next', async () => {
    calls.post.length = 0;
    renderModule('sales');
    fireEvent.click(await screen.findByRole('button', { name: 'Receipts' }));
    fireEvent.click(await screen.findByRole('button', { name: /New customer receipt/i }));
    await vi.waitFor(() => {
      if (!pick('c1')) throw new Error('customers not loaded');
    });
    fireEvent.change(pick('c1')!, { target: { value: 'c1' } });
    fireEvent.change(await screen.findByLabelText(/Total received/), { target: { value: '1200' } });
    fireEvent.click(screen.getByRole('button', { name: /Spread over bills/ }));
    expect((screen.getByLabelText('Amount for SINV-0000') as HTMLInputElement).value).toBe(
      '800.00',
    );
    expect((screen.getByLabelText('Amount for SINV-0001') as HTMLInputElement).value).toBe(
      '400.00',
    );
    fireEvent.change(pick('Bank Transfer')!, { target: { value: 'Cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await vi.waitFor(() => expect(calls.post).toHaveLength(1));
    expect(calls.post[0]!.body).toMatchObject({
      amount: 1200,
      allocations: [
        { salesInvoiceId: 'si0', allocatedAmount: 800 },
        { salesInvoiceId: 'si1', allocatedAmount: 400 },
      ],
    });
  });
});

describe('Receipt and bill from several orders', () => {
  afterEach(cleanup);
  const pick = (hasOption: string) =>
    document.querySelector(`select:has(option[value="${hasOption}"])`) as HTMLSelectElement | null;
  const open = async (tab: string, button: RegExp) => {
    calls.post.length = 0;
    renderModule('purchase');
    fireEvent.click(await screen.findByRole('button', { name: tab }));
    fireEvent.click(await screen.findByRole('button', { name: button }));
    await vi.waitFor(() => {
      if (!pick('s1')) throw new Error('suppliers not loaded');
    });
    fireEvent.change(pick('s1')!, { target: { value: 's1' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: /PO-NEW1/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /PO-NEW2/ }));
    await vi.waitFor(() =>
      expect(document.querySelectorAll('input[aria-label="Quantity"]')).toHaveLength(2),
    );
  };

  it('one receipt can take lines from two orders, each tied to its own order line', async () => {
    await open('Receipts', /New purchase receipt/i);
    await vi.waitFor(() => {
      if (!pick('wh1')) throw new Error('warehouses not loaded');
    });
    fireEvent.change(pick('wh1')!, { target: { value: 'wh1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await vi.waitFor(() => expect(calls.post).toHaveLength(1));
    const body = calls.post[0]!.body as { items: { poItemId: string }[]; purchaseOrderId?: string };
    expect(body.items.map((l) => l.poItemId)).toEqual(['po-new1-l', 'po-new2-l']);
    expect(body.purchaseOrderId).toBeUndefined();
  });

  it('ticking a receipt as well does not drop the ticked orders that have no receipt', async () => {
    await open('Bills', /New purchase bill/i);
    fireEvent.click(await screen.findByRole('checkbox', { name: /PR-0001/ }));
    await vi.waitFor(() =>
      // the receipt's line plus the two ticked orders' lines (none of them came from this receipt)
      expect(document.querySelectorAll('input[aria-label="Quantity"]')).toHaveLength(3),
    );
  });

  it('warns when a copied line is given a different rate', async () => {
    await open('Bills', /New purchase bill/i);
    const rate = document.querySelector('input[aria-label="Rate"]') as HTMLInputElement;
    fireEvent.change(rate, { target: { value: '999' } });
    expect(
      await screen.findByText(/Rate is 999 but the order \/ receipt said 100/),
    ).toBeInTheDocument();
  });

  it('one bill can take lines from two orders', async () => {
    await open('Bills', /New purchase bill/i);
    fireEvent.change(document.getElementById('billNo')!, { target: { value: 'RT/90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await vi.waitFor(() => expect(calls.post).toHaveLength(1));
    const body = calls.post[0]!.body as { items: { poItemId: string }[]; purchaseOrderId?: string };
    expect(body.items.map((l) => l.poItemId)).toEqual(['po-new1-l', 'po-new2-l']);
    expect(body.purchaseOrderId).toBeUndefined();
  });
});
