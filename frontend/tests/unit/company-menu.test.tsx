import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const calls = vi.hoisted(() => [] as { method: string; url: string; body?: unknown }[]);
const world = vi.hoisted(() => ({ role: 'ADMIN', deleteError: null as unknown }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, refresh: vi.fn() }),
  usePathname: () => '/dashboard',
}));
vi.mock('@/providers/AuthProvider', () => ({
  useAuthContext: () => ({
    user: { id: 'u1', email: 'a@b.c', role: world.role },
    isLoading: false,
    isAuthenticated: true,
  }),
}));
vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) => {
      if (url.endsWith('/companies/current')) return Promise.resolve(COMPANY);
      return Promise.resolve({});
    },
    post: (url: string) => {
      calls.push({ method: 'POST', url });
      return Promise.resolve({});
    },
    delete: (url: string, config?: { data?: unknown }) => {
      calls.push({ method: 'DELETE', url, body: config?.data });
      if (url.endsWith('/companies/current') && world.deleteError)
        return Promise.reject(world.deleteError);
      return Promise.resolve({});
    },
  },
}));

import { CompanyMenuDrawer } from '@/features/companies/components/CompanyMenuDrawer';
import { Sidebar } from '@/components/layout/Sidebar';
import type { Company } from '@/features/companies/types/company.types';
import { ApiClientError } from '@/services/api/api-error';

const COMPANY = {
  id: 'c1',
  name: 'Neel Fabrics Test',
  abbreviation: 'NFT',
  legalName: 'Neel Fabrics Test Private Limited',
  gstin: '24AAPFU0939F1Z1',
  stateCode: '24',
  city: 'Surat',
  syncStatus: 'SUCCESS',
  accountingReady: true,
  awaitingConnection: false,
  connection: {
    own: true,
    baseUrl: 'http://erp.test',
    siteName: 'neel.localhost',
    keyHint: '…1',
    checkedAt: null,
  },
} as unknown as Company;

const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {ui}
  </QueryClientProvider>
);

describe('Company settings panel', () => {
  const onClose = vi.fn();
  beforeEach(() => {
    calls.length = 0;
    world.role = 'ADMIN';
    world.deleteError = null;
    [push, replace, onClose].forEach((f) => f.mockClear());
  });
  afterEach(cleanup);

  const open = () => render(wrap(<CompanyMenuDrawer company={COMPANY} open onClose={onClose} />));

  it('is named after the company and offers change company, log out and delete company', () => {
    open();
    const panel = screen.getByRole('dialog');
    expect(within(panel).getByText('Neel Fabrics Test')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Change company/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Log out/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Delete company/ })).toBeInTheDocument();
  });

  it('Change company goes back to the company list', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Change company/ }));
    expect(push).toHaveBeenCalledWith('/companies');
    expect(onClose).toHaveBeenCalled();
  });

  it('Log out signs out', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Log out/ }));
    await waitFor(() => expect(calls.some((c) => c.url === '/session/logout')).toBe(true));
    // The panel is kept alive behind the login page, so it must not be left open there.
    expect(onClose).toHaveBeenCalled();
  });

  it('someone who may not manage the company does not see Delete company', () => {
    world.role = 'VIEWER';
    open();
    expect(screen.queryByRole('button', { name: /Delete company/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Change company/ })).toBeInTheDocument();
  });

  it('delete asks for the name to be typed, and stays off until it matches', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Delete company/ }));
    const confirm = screen.getByRole('button', { name: 'Delete Company' }) as HTMLButtonElement;
    expect(screen.getByText('Delete Neel Fabrics Test?')).toBeInTheDocument();
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Type the company name/), {
      target: { value: 'Neel Fabrics' },
    });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Type the company name/), {
      target: { value: ' neel fabrics TEST ' },
    });
    expect(confirm.disabled).toBe(false);
  });

  it('deletes with the typed name, forgets the company in the browser and goes to the list', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Delete company/ }));
    fireEvent.change(screen.getByLabelText(/Type the company name/), {
      target: { value: 'Neel Fabrics Test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Company' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/companies'));
    // Nothing is left open behind the list: no dialog, and the panel itself is closed.
    await waitFor(() => expect(screen.queryByText('Delete Neel Fabrics Test?')).toBeNull());
    expect(onClose).toHaveBeenCalled();
    expect(calls.filter((c) => c.method === 'DELETE')).toEqual([
      {
        method: 'DELETE',
        url: '/proxy/companies/current',
        body: { confirmName: 'Neel Fabrics Test' },
      },
      { method: 'DELETE', url: '/session/company', body: undefined },
    ]);
  });

  it('shows the refusal in plain words and keeps the company when it has records', async () => {
    world.deleteError = new ApiClientError({
      message:
        'Neel Fabrics Test already has saved records (3 items, 2 invoices), so it cannot be deleted. Books have to be kept. A company you no longer use can be left as it is.',
      status: 409,
      code: 'CONFLICT_STATE',
    });
    open();
    fireEvent.click(screen.getByRole('button', { name: /Delete company/ }));
    fireEvent.change(screen.getByLabelText(/Type the company name/), {
      target: { value: 'Neel Fabrics Test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Company' }));
    expect(
      await screen.findByText(/already has saved records \(3 items, 2 invoices\)/),
    ).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.url === '/session/company')).toHaveLength(0);
  });
});

describe('Company card at the bottom of the sidebar', () => {
  afterEach(cleanup);
  beforeEach(() => {
    world.role = 'ADMIN';
    calls.length = 0;
  });

  const renderSidebar = () =>
    render(
      wrap(
        <Sidebar
          collapsed={false}
          onToggleCollapse={vi.fn()}
          mobileOpen={false}
          onCloseMobile={vi.fn()}
        />,
      ),
    );

  it('says Settings instead of Switch company, and opens the panel when tapped', async () => {
    renderSidebar();
    const card = await screen.findAllByRole('button', { name: 'Neel Fabrics Test: settings' });
    expect(screen.queryByText(/Switch company/)).toBeNull();
    expect(screen.getAllByText(/Accounting ready · Settings/).length).toBeGreaterThan(0);
    fireEvent.click(card[0]!);
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByRole('button', { name: /Change company/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Log out/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Delete company/ })).toBeInTheDocument();
  });

  // The app keeps a page you leave (hidden) behind the next one, with its panels as they were.
  // Signing in again and opening a company brings that same page back: the panel must be shut.
  const renderKept = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (mode: 'visible' | 'hidden') => (
      <QueryClientProvider client={client}>
        <Activity mode={mode}>
          <Sidebar
            collapsed={false}
            onToggleCollapse={vi.fn()}
            mobileOpen={false}
            onCloseMobile={vi.fn()}
          />
        </Activity>
      </QueryClientProvider>
    );
    const view = render(tree('visible'));
    return {
      leave: () => view.rerender(tree('hidden')),
      // Back on the page, with the company loaded again: this is when a panel left open shows.
      comeBack: async () => {
        view.rerender(tree('visible'));
        await screen.findAllByRole('button', { name: 'Neel Fabrics Test: settings' });
      },
    };
  };

  const openPanel = async () => {
    const card = await screen.findAllByRole('button', { name: 'Neel Fabrics Test: settings' });
    fireEvent.click(card[0]!);
    return within(await screen.findByRole('dialog'));
  };

  it('Change company: the panel is shut when you come back to this page', async () => {
    const page = renderKept();
    const panel = await openPanel();
    fireEvent.click(panel.getByRole('button', { name: /Change company/ }));
    expect(push).toHaveBeenCalledWith('/companies');
    page.leave();
    await page.comeBack();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Log out: the panel is shut when you sign in again and come back to this page', async () => {
    const page = renderKept();
    const panel = await openPanel();
    fireEvent.click(panel.getByRole('button', { name: /Log out/ }));
    await waitFor(() => expect(calls.some((c) => c.url === '/session/logout')).toBe(true));
    page.leave();
    await page.comeBack();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaving with the panel still open (the Back button) shuts it', async () => {
    const page = renderKept();
    await openPanel();
    page.leave();
    await page.comeBack();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaving with the Delete dialog open does not leave it waiting on return', async () => {
    const page = renderKept();
    const panel = await openPanel();
    fireEvent.click(panel.getByRole('button', { name: /Delete company/ }));
    expect(await screen.findByText('Delete Neel Fabrics Test?')).toBeInTheDocument();
    page.leave();
    await page.comeBack();
    expect(screen.queryByText('Delete Neel Fabrics Test?')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
