import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const posts = vi.hoisted(() => [] as { url: string; body: unknown }[]);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const COMPANIES = [
  {
    id: 'c1',
    name: 'Shree Krishna Textiles',
    abbreviation: 'SKT',
    legalName: 'Shree Krishna Textiles Private Limited',
    gstin: '24AAPFU0939F1Z1',
    stateCode: '24',
    city: 'Surat',
    syncStatus: 'SUCCESS',
    accountingReady: true,
  },
  {
    id: 'c2',
    name: 'Another Traders',
    abbreviation: 'ANO',
    legalName: 'Another Traders LLP',
    gstin: '27AAPFU0939F1ZV',
    stateCode: '27',
    city: 'Mumbai',
    syncStatus: 'PENDING',
    accountingReady: false,
  },
];

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) =>
      Promise.resolve(url.includes('/session/company') ? { companyId: 'c1' } : COMPANIES),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return Promise.resolve({});
    },
  },
}));

import { CompanyPicker } from '@/features/companies/components/CompanyPicker';

const renderIt = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CompanyPicker />
    </QueryClientProvider>,
  );

describe('Company picker (after sign-in)', () => {
  afterEach(() => {
    cleanup();
    posts.length = 0;
    push.mockClear();
  });

  it('lists every company with its GSTIN, city and accounting setup state', async () => {
    renderIt();
    expect(await screen.findByText('Shree Krishna Textiles')).toBeInTheDocument();
    expect(screen.getByText('Another Traders')).toBeInTheDocument();
    expect(screen.getByText(/GSTIN 24AAPFU0939F1Z1/)).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Setting up in accounting')).toBeInTheDocument();
    expect(await screen.findByText('Working in this one')).toBeInTheDocument();
  });

  it('opening a company remembers it and goes to its dashboard', async () => {
    renderIt();
    await screen.findByText('Another Traders');
    fireEvent.click(screen.getAllByRole('button', { name: 'Open' })[0]!);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(posts).toEqual([{ url: '/session/company', body: { companyId: 'c2' } }]);
  });

  it('Add company shows the setup form and Cancel returns to the list', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: /Add company/ }));
    expect(await screen.findByText('Company Identity & GST')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Choose a company')).toBeInTheDocument();
  });
});
