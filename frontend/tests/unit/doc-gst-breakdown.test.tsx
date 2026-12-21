import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DocViewDrawer } from '@/features/trade/components/DocViewDrawer';
import { KINDS } from '@/features/trade/config';

const kind = KINDS.sales.find((k) => k.key === 'invoice')!;

describe('Draft invoice detail', () => {
  afterEach(cleanup);

  it('shows the GST that accounting worked out and the final total', () => {
    render(
      <DocViewDrawer
        kind={kind}
        onClose={() => {}}
        doc={{
          id: '1',
          code: 'SINV-0002',
          status: 'DRAFT',
          subtotal: 3000,
          cgstAmount: 270,
          sgstAmount: 270,
          igstAmount: 0,
          totalAmount: 3540,
          placeOfSupply: '24',
          customer: { id: 'c', name: 'Retail Buyer' },
        }}
      />,
    );
    expect(screen.getByText('Amount before GST')).toBeInTheDocument();
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.queryByText('IGST')).not.toBeInTheDocument();
    expect(screen.getByText(/Gujarat/)).toBeInTheDocument();
    expect(screen.getByText(/Check the GST above/)).toBeInTheDocument();
  });

  it('warns on a draft accounting has not confirmed', () => {
    render(
      <DocViewDrawer
        kind={kind}
        onClose={() => {}}
        doc={{ id: '2', code: 'SINV-0003', status: 'DRAFT', syncStatus: 'RETRY_REQUIRED' }}
      />,
    );
    expect(screen.getByText(/Accounting has not confirmed this draft/)).toBeInTheDocument();
  });
});
