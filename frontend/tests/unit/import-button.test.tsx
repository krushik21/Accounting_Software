import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failedCsv, ImportButton } from '@/features/imports/ImportButton';

const posted: string[] = [];
const result = (saved: boolean) => ({
  saved,
  total: 2,
  ok: 1,
  failed: 1,
  headers: ['Name', 'City'],
  rows: [
    { row: 2, name: 'Meera', values: { Name: 'Meera', City: 'Surat' }, errors: [] },
    { row: 3, name: 'Kavya', values: { Name: 'Kavya', City: '' }, errors: ['City is empty'] },
  ],
});

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: async <T,>(p: Promise<{ data: { data: T } }>) => (await p).data.data,
  browserApiClient: {
    post: (url: string) => {
      posted.push(url);
      return Promise.resolve({ data: { data: result(url.endsWith('save=true')) } });
    },
  },
}));

afterEach(cleanup);

describe('Bulk import', () => {
  it('checks the file first, shows the bad rows, and saves only when asked', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ImportButton kind="customers" />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(['Name'], 'c.csv')] },
    });
    expect(await screen.findByText(/1 of 2 rows are ready. Nothing is saved yet/)).toBeInTheDocument();
    expect(screen.getByText('City is empty')).toBeInTheDocument();
    expect(posted).toEqual(['/proxy/imports/customers?save=false']);

    fireEvent.click(screen.getByRole('button', { name: 'Save 1 rows' }));
    expect(await screen.findByText(/1 of 2 saved/)).toBeInTheDocument();
    expect(posted[1]).toBe('/proxy/imports/customers?save=true');
  });

  it('gives back only the rows with errors, with the reason', () => {
    expect(failedCsv(result(false))).toBe('Name,City,Error\nKavya,,City is empty');
  });
});
