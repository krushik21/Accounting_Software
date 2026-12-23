import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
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
    awaitingConnection: false,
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
    awaitingConnection: false,
  },
  {
    id: 'c3',
    name: 'Waiting Mills',
    abbreviation: 'WAI',
    legalName: 'Waiting Mills Private Limited',
    gstin: '29AAPFU0939F1ZT',
    stateCode: '29',
    city: 'Bengaluru',
    syncStatus: 'PENDING',
    accountingReady: false,
    awaitingConnection: true,
  },
  {
    id: 'c4',
    name: 'Stuck Fabrics',
    abbreviation: 'STU',
    legalName: 'Stuck Fabrics LLP',
    gstin: '33AAPFU0939F1ZP',
    stateCode: '33',
    city: 'Chennai',
    syncStatus: 'FAILED',
    accountingReady: false,
    awaitingConnection: false,
  },
  {
    id: 'c5',
    name: 'Open Books Ltd',
    abbreviation: 'OPB',
    legalName: 'Open Books Limited',
    gstin: '07AAPFU0939F1ZG',
    stateCode: '07',
    city: 'Delhi',
    syncStatus: 'SUCCESS',
    accountingReady: true,
    awaitingConnection: false,
  },
];

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) =>
      Promise.resolve(url.includes('/session/company') ? { companyId: 'c1' } : COMPANIES),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return Promise.resolve(url === '/proxy/companies' ? { id: 'c9' } : {});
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
    expect(screen.getAllByText('Ready')).toHaveLength(2);
    expect(screen.getByText('Setting up in accounting')).toBeInTheDocument();
    expect(screen.getByText('Waiting for ERPNext connection')).toBeInTheDocument();
    expect(screen.getByText('Setup failed')).toBeInTheDocument();
    expect(await screen.findByText('Working in this one')).toBeInTheDocument();
  });

  it('opening a finished company remembers it and goes to its dashboard', async () => {
    renderIt();
    await screen.findByText('Open Books Ltd');
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(posts).toEqual([{ url: '/session/company', body: { companyId: 'c5' } }]);
  });

  it('a company that is not finished goes to its setup screens, whatever stage it is at', async () => {
    renderIt();
    await screen.findByText('Waiting Mills');
    fireEvent.click(screen.getByRole('button', { name: 'Finish setup' }));
    expect(push).toHaveBeenLastCalledWith('/companies/c3/setup');
    fireEvent.click(screen.getByRole('button', { name: 'View progress' }));
    expect(push).toHaveBeenLastCalledWith('/companies/c2/setup');
    fireEvent.click(screen.getByRole('button', { name: 'Fix setup' }));
    expect(push).toHaveBeenLastCalledWith('/companies/c4/setup');
    expect(posts).toEqual([]); // the setup page chooses the company itself
  });

  it('after a new company is saved, goes on to connect it', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: /Add company/ }));
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/^Company Name/, 'ZZ Test Company');
    type(/^Abbreviation/, 'TST');
    type(/^Registered Legal Name/, 'ZZ Test Company Private Limited');
    type(/^GSTIN/, '24AAPFU0939F2Z0');
    type(/^Address Line 1/, 'Plot 12, Ring Road');
    type(/^City/, 'Surat');
    type(/^Pincode/, '395003');
    type(/^ERPNext Site Name/, 'tst.example.com');
    fireEvent.click(screen.getByRole('button', { name: /Save Company & Continue/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/companies/c9/setup'));
  });

  it('Add company shows the setup form and Cancel returns to the list', async () => {
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: /Add company/ }));
    expect(await screen.findByText('Company Identity & GST')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Choose a company')).toBeInTheDocument();
  });

  // The app keeps a page you leave (hidden) behind the next one, with everything it had on screen.
  // "Change company" brings that same page back, so its state must be fresh when it is shown again.
  const renderKept = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (mode: 'visible' | 'hidden') => (
      <QueryClientProvider client={client}>
        <Activity mode={mode}>
          <CompanyPicker />
        </Activity>
      </QueryClientProvider>
    );
    const view = render(tree('visible'));
    return {
      leave: () => view.rerender(tree('hidden')),
      comeBack: () => view.rerender(tree('visible')),
    };
  };

  it('coming back with Change company finds every button usable, not stuck on Opening', async () => {
    const page = renderKept();
    await screen.findByText('Open Books Ltd');
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));

    page.leave();
    page.comeBack();

    expect(await screen.findByText('Open Books Ltd')).toBeInTheDocument();
    expect(screen.queryByText(/Opening/)).toBeNull();
    for (const name of ['Open', 'Continue', 'Finish setup', 'View progress', 'Fix setup']) {
      expect(screen.getByRole('button', { name })).toBeEnabled();
    }
  });

  it('after a company was added, coming back shows the list and not the add form', async () => {
    const page = renderKept();
    fireEvent.click(await screen.findByRole('button', { name: /Add company/ }));
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/^Company Name/, 'ZZ Test Company');
    type(/^Abbreviation/, 'TST');
    type(/^Registered Legal Name/, 'ZZ Test Company Private Limited');
    type(/^GSTIN/, '24AAPFU0939F2Z0');
    type(/^Address Line 1/, 'Plot 12, Ring Road');
    type(/^City/, 'Surat');
    type(/^Pincode/, '395003');
    type(/^ERPNext Site Name/, 'tst.example.com');
    fireEvent.click(screen.getByRole('button', { name: /Save Company & Continue/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/companies/c9/setup'));

    page.leave();
    page.comeBack();

    expect(await screen.findByText('Choose a company')).toBeInTheDocument();
    expect(screen.queryByText('Add a company')).toBeNull();
  });
});
