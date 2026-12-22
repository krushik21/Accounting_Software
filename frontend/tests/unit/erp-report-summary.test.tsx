import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ErpReportView } from '@/features/reports/views/ErpReportView';

afterEach(cleanup);

describe('General ledger summary', () => {
  it('keeps Opening / Total / Closing on screen while the lines are paged', () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({
      account: `Sales ${i + 1}`,
      debit: 0,
      credit: 10,
      balance: 10 * (i + 1),
    }));
    const data = {
      columns: [
        { label: 'Account', fieldname: 'account', fieldtype: 'Data' },
        { label: 'Debit', fieldname: 'debit', fieldtype: 'Currency' },
        { label: 'Credit', fieldname: 'credit', fieldtype: 'Currency' },
        { label: 'Balance', fieldname: 'balance', fieldtype: 'Currency' },
      ],
      result: [
        { account: "'Opening'", debit: 0, credit: 0, balance: 0 },
        ...lines,
        { account: "'Total'", debit: 0, credit: 600, balance: 0 },
        { account: "'Closing (Opening + Total)'", debit: 0, credit: 600, balance: 600 },
      ],
    };
    render(<ErpReportView data={data as never} file="gl" />);
    const box = screen.getByLabelText('Whole report summary');
    expect(box).toHaveTextContent('Opening');
    expect(box).toHaveTextContent('Total');
    expect(box).toHaveTextContent('Closing (Opening + Total)');
    // the summary lines are not repeated as table rows; 60 lines are paged (50 on page 1)
    expect(screen.getByRole('heading', { name: /Report/ })).toHaveTextContent('(60)');
    expect(screen.queryByText('Sales 60')).not.toBeInTheDocument();
  });
});
