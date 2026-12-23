import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErpReportView } from '@/features/reports/views/ErpReportView';

describe('ErpReportView', () => {
  it('reads the Total row ERPNext sends as a list, and drops the quotes around headings', () => {
    const data = {
      columns: [
        { fieldname: 'party', label: 'Customer', fieldtype: 'Data' },
        { fieldname: 'currency', label: 'Currency', fieldtype: 'Data', hidden: 1 },
        { fieldname: 'closing', label: 'Closing Balance', fieldtype: 'Currency' },
      ],
      result: [
        { party: "'Retail Buyer'", currency: 'INR', closing: 1280 },
        ['Total', null, 1280],
      ],
    };
    render(<ErpReportView data={data} file="x" />);
    const summary = screen.getByLabelText('Whole report summary');
    expect(within(summary).getByText(/1,280/)).toBeTruthy();
    expect(screen.getByText('Retail Buyer')).toBeTruthy();
  });
});
