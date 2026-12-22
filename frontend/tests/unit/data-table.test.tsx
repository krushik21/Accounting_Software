import type { ColumnDef } from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable } from '@/components/tables/DataTable';

interface SampleRow {
  code: string;
  name: string;
}

const columns: ColumnDef<SampleRow, unknown>[] = [
  { accessorKey: 'code', header: 'Code' },
  { accessorKey: 'name', header: 'Name' },
];

describe('DataTable', () => {
  it('renders rows and columns', () => {
    const { getByText } = render(
      <DataTable data={[{ code: 'CUST-0001', name: 'Arvind Textiles' }]} columns={columns} />,
    );

    expect(getByText('Code')).toBeInTheDocument();
    expect(getByText('CUST-0001')).toBeInTheDocument();
    expect(getByText('Arvind Textiles')).toBeInTheDocument();
  });

  it('renders empty state when data is empty', () => {
    const { getByText } = render(
      <DataTable data={[]} columns={columns} emptyTitle="No customers yet" />,
    );
    expect(getByText('No customers yet')).toBeInTheDocument();
  });

  it('renders error state with correlation id', () => {
    const { getByText } = render(
      <DataTable
        data={[]}
        columns={columns}
        error={{ message: 'Backend unavailable', correlationId: 'cid-999' }}
      />,
    );
    expect(getByText('Backend unavailable')).toBeInTheDocument();
    expect(getByText('Reference: cid-999')).toBeInTheDocument();
  });
});

describe('DataTable numeric columns', () => {
  it('right-aligns the header and the cells of a column marked align: right', () => {
    render(
      <DataTable
        data={[{ n: 'a', amt: '10' }]}
        columns={[
          { header: 'Name', accessorKey: 'n' },
          { header: 'Amount', accessorKey: 'amt', meta: { align: 'right' } },
        ]}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toHaveClass('text-right');
    expect(screen.getByRole('cell', { name: '10' })).toHaveClass('text-right');
    expect(screen.getByRole('columnheader', { name: 'Name' })).not.toHaveClass('text-right');
  });
});
