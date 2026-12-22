import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OutstandingView } from '@/features/reports/views/TradeViews';

afterEach(cleanup);

const pager = {
  page: 1,
  page2: 1,
  pageSize: 20,
  setPage: vi.fn(),
  setPage2: vi.fn(),
  setPageSize: vi.fn(),
  loadAll: vi.fn(),
};

describe('Outstanding report: credit with a party', () => {
  it('shows what a supplier owes you, apart from what you owe', () => {
    render(
      <OutstandingView
        pager={pager as never}
        data={
          {
            totalReceivable: 0,
            totalPayable: 1000,
            receivables: [],
            payables: [],
            supplierCredits: [
              {
                party: { id: 's1', code: 'SUP-1', name: 'Rathi Textiles' },
                creditAmount: 2000,
                invoices: 1,
              },
            ],
            totalSupplierCredit: 2000,
          } as never
        }
      />,
    );
    expect(screen.getByText('Credit with suppliers')).toBeInTheDocument();
    expect(screen.getByText('Credit with suppliers (they owe you)')).toBeInTheDocument();
    expect(screen.getByText('Rathi Textiles (SUP-1)')).toBeInTheDocument();
    expect(screen.queryByText('Credit with customers')).not.toBeInTheDocument();
  });
});
