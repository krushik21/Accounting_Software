import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReportTable } from '@/features/reports/views/ReportTable';

const rows = Array.from({ length: 120 }, (_, i) => ({ n: `ENTRY-${i + 1}` }));

describe('ReportTable', () => {
  afterEach(cleanup);

  it('draws one page of a long report, and all rows are still counted', () => {
    render(
      <ReportTable title="Ledger" rows={rows} cols={[{ h: 'Entry', v: (r) => r.n }]} file="x" />,
    );
    expect(screen.getByText('(120)')).toBeInTheDocument();
    expect(screen.getByText('ENTRY-1')).toBeInTheDocument();
    expect(screen.getByText('ENTRY-50')).toBeInTheDocument();
    expect(screen.queryByText('ENTRY-51')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText('ENTRY-51')).toBeInTheDocument();
    expect(screen.queryByText('ENTRY-1')).not.toBeInTheDocument();
  });

  it('shows a short report whole, with no pager', () => {
    render(
      <ReportTable
        title="Ledger"
        rows={rows.slice(0, 5)}
        cols={[{ h: 'Entry', v: (r) => r.n }]}
        file="x"
      />,
    );
    expect(screen.getByText('ENTRY-5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument();
  });

  it('with server paging: shows the page it was given, counts all rows, asks for the next page', () => {
    const onPage = vi.fn();
    render(
      <ReportTable
        title="Invoices"
        rows={rows.slice(0, 25)}
        cols={[{ h: 'Entry', v: (r) => r.n }]}
        file="x"
        server={{ page: 1, pageSize: 25, total: 120, onPage, onPageSize: vi.fn() }}
      />,
    );
    expect(screen.getByText('(120)')).toBeInTheDocument();
    expect(screen.getByText('ENTRY-25')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(onPage).toHaveBeenCalledWith(2);
  });
});
