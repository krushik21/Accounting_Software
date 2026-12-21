import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadDemoDataButton } from '@/features/dashboard/components/LoadDemoDataButton';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/services/api/client/browser-api-client', () => ({
  browserApiClient: api,
  unwrapApiResponse: (p: Promise<unknown>) => p,
}));

const status = (over: object = {}) => ({
  enabled: true,
  running: false,
  log: [],
  error: null,
  finishedAt: null,
  ...over,
});

function renderIt() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <LoadDemoDataButton />
    </QueryClientProvider>,
  );
}

describe('Load demo data', () => {
  afterEach(() => {
    cleanup();
    api.get.mockReset();
    api.post.mockReset();
  });

  it('is not shown when the server does not allow it', async () => {
    api.get.mockResolvedValue(status({ enabled: false }));
    const { container } = renderIt();
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('asks first, then starts the load', async () => {
    api.get.mockResolvedValue(status());
    api.post.mockResolvedValue(status({ running: true }));
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Load demo data' }));
    expect(screen.getByText(/adds real entries/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Load demo data' }).at(-1)!);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/proxy/demo-data'));
  });

  it('shows which steps failed after a load', async () => {
    api.get.mockResolvedValue(
      status({
        finishedAt: '2026-12-21T10:00:00Z',
        log: ['ok    Purchase order, draft', 'FAILED Bill fully paid: ERPNext is down'],
      }),
    );
    renderIt();
    expect(await screen.findByText(/1 steps worked, 1 did not/)).toBeInTheDocument();
    expect(screen.getByText('Bill fully paid: ERPNext is down')).toBeInTheDocument();
  });
});
