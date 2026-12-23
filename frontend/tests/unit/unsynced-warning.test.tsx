import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportsApi } from '@/features/reports/api';
import { UnsyncedWarning } from '@/features/reports/UnsyncedWarning';

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UnsyncedWarning />
    </QueryClientProvider>,
  );

describe('UnsyncedWarning', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the documents the books do not have and where to retry them', async () => {
    vi.spyOn(reportsApi, 'get').mockResolvedValue({
      total: 1,
      failed: 1,
      waiting: 0,
      documents: [{ type: 'Purchase bill', side: 'purchase', code: 'PINV-0001', failed: true }],
    });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Purchase bill PINV-0001 (failed)');
    expect(screen.getByRole('link', { name: 'Purchases' })).toBeTruthy();
  });

  it('says nothing when everything has synced', async () => {
    const get = vi
      .spyOn(reportsApi, 'get')
      .mockResolvedValue({ total: 0, failed: 0, waiting: 0, documents: [] });
    show();
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
