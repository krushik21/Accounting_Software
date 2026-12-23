import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const calls = vi.hoisted(() => [] as { method: string; url: string; body: unknown }[]);
const world = vi.hoisted(() => ({
  companies: [] as Record<string, unknown>[],
  selected: 'other' as string | null,
  role: 'ADMIN' as string,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, refresh: vi.fn() }),
}));
vi.mock('@/providers/AuthProvider', () => ({
  useAuthContext: () => ({ user: { role: world.role }, isLoading: false, isAuthenticated: true }),
}));
vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) =>
      Promise.resolve(
        url.includes('/session/company')
          ? { companyId: world.selected }
          : url.includes('/masters/')
            ? []
            : world.companies,
      ),
    post: (url: string, body: unknown) => {
      calls.push({ method: 'POST', url, body });
      if (url === '/session/company') {
        world.selected = (body as { companyId: string }).companyId;
        return Promise.resolve({});
      }
      if (url.endsWith('/connection/test'))
        return Promise.resolve({
          ok: true,
          checks: [
            { id: 'address', label: 'ERPNext address', ok: true, message: 'ERPNext answered' },
          ],
        });
      return Promise.resolve({});
    },
    put: (url: string, body: unknown) => {
      calls.push({ method: 'PUT', url, body });
      return Promise.resolve({});
    },
  },
}));

import { CompanySetupFlow } from '@/features/companies/components/CompanySetupFlow';
import { COMPANIES_QUERY_KEY } from '@/features/companies/hooks/useCompany';

const company = (over: Record<string, unknown>) => ({
  id: 'c9',
  name: 'ZZ Test Company',
  abbreviation: 'TST',
  legalName: 'ZZ Test Company Private Limited',
  gstin: '24AAPFU0939F2Z0',
  stateCode: '24',
  city: 'Surat',
  booksStartDate: '2026-04-01',
  syncStatus: 'PENDING',
  syncError: null,
  accountingReady: false,
  awaitingConnection: false,
  connection: {
    own: true,
    baseUrl: 'http://erp.test',
    siteName: 'tst.example.com',
    keyHint: '…1234',
    checkedAt: null,
  },
  ...over,
});

let queryClient: QueryClient;
const renderFlow = () => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <CompanySetupFlow companyId="c9" />
    </QueryClientProvider>,
  );
};

describe('Finishing a company after it is saved', () => {
  beforeEach(() => {
    calls.length = 0;
    push.mockClear();
    replace.mockClear();
    world.selected = 'other';
    world.role = 'ADMIN';
    world.companies = [];
  });
  afterEach(cleanup);

  it('chooses this company first, so the calls that follow reach it', async () => {
    world.companies = [company({ awaitingConnection: true })];
    renderFlow();
    await screen.findByText('Connect to ERPNext');
    expect(calls[0]).toEqual({
      method: 'POST',
      url: '/session/company',
      body: { companyId: 'c9' },
    });
  });

  it('a company waiting for its connection shows the connect step, at the second step', async () => {
    world.selected = 'c9';
    world.companies = [
      company({
        awaitingConnection: true,
        connection: {
          own: false,
          baseUrl: null,
          siteName: 'tst.example.com',
          keyHint: null,
          checkedAt: null,
        },
      }),
    ];
    renderFlow();
    expect(await screen.findByText('Connect to ERPNext')).toBeInTheDocument();
    expect(screen.getByText('Set up ZZ Test Company')).toBeInTheDocument();
    expect(screen.getByText('Connect ERPNext').closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect((screen.getByLabelText(/^Site Name/) as HTMLInputElement).value).toBe('tst.example.com');
  });

  it('while ERPNext makes the books it shows progress, and says what is being made', async () => {
    world.selected = 'c9';
    world.companies = [company({})];
    renderFlow();
    expect(await screen.findByText('Setting up ZZ Test Company in ERPNext')).toBeInTheDocument();
    expect(screen.getByText(/standard Indian chart of accounts/)).toBeInTheDocument();
    expect(screen.getByText('Set up books').closest('li')).toHaveAttribute('aria-current', 'step');
  });

  it('says when ERPNext is slow to answer and is trying again by itself', async () => {
    world.selected = 'c9';
    world.companies = [
      company({ syncStatus: 'RETRY_REQUIRED', syncError: 'Accounting service is unreachable' }),
    ];
    renderFlow();
    expect(await screen.findByText(/Trying again by itself/)).toBeInTheDocument();
  });

  it('when setup fails it says why in plain words and offers Retry and a new key', async () => {
    world.selected = 'c9';
    world.companies = [
      company({
        syncStatus: 'FAILED',
        syncError: 'ENGINE_VALIDATION_ERROR: Accounting engine rejected the request',
      }),
    ];
    renderFlow();
    expect(await screen.findByText('Setup did not finish')).toBeInTheDocument();
    expect(screen.getByText(/Accounting did not accept this/)).toBeInTheDocument();
    expect(screen.queryByText(/ENGINE_VALIDATION_ERROR/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Change Key' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry Setup' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url === '/proxy/companies/current/retry-sync')).toBe(true),
    );
  });

  it('when the books are ready it moves on by itself', async () => {
    world.selected = 'c9';
    world.companies = [company({})];
    renderFlow();
    await screen.findByText('Setting up ZZ Test Company in ERPNext');
    act(() => {
      queryClient.setQueryData(COMPANIES_QUERY_KEY, [
        company({ syncStatus: 'SUCCESS', accountingReady: true }),
      ]);
    });
    // The optional business details come next; nothing in them is needed to start.
    expect(await screen.findByText('Finish business setup')).toBeInTheDocument();
    expect(screen.getByText('Business details').closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('a company that was finished long ago goes straight to its dashboard', async () => {
    world.selected = 'c9';
    world.companies = [company({ syncStatus: 'SUCCESS', accountingReady: true })];
    renderFlow();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('says so when the company is not in the list', async () => {
    world.selected = 'c9';
    world.companies = [];
    renderFlow();
    expect(await screen.findByText(/This company was not found/)).toBeInTheDocument();
  });

  it('only an administrator can finish a company', async () => {
    world.selected = 'c9';
    world.role = 'VIEWER';
    world.companies = [company({ awaitingConnection: true })];
    renderFlow();
    expect(
      await screen.findByText(/Only an administrator can finish setting up/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Connect to ERPNext')).toBeNull();
  });
});
