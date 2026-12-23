import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as { method: string; url: string; body: unknown }[]);
const mode = vi.hoisted(() => ({ passes: true }));
/** What the server says about creating sites; null means it cannot. */
const site = vi.hoisted(() => ({ state: null as string | null, afterCreate: 'creating' }));

const RESULT_OK = {
  ok: true,
  checks: [{ id: 'address', label: 'ERPNext address', ok: true, message: 'ERPNext answered' }],
};
const RESULT_BAD = {
  ok: false,
  checks: [
    {
      id: 'key',
      label: 'API key and secret',
      ok: false,
      message:
        'ERPNext did not accept this key and secret. Generate a new pair for the user and paste both.',
    },
  ],
};

vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) =>
      url.endsWith('/current/site')
        ? Promise.resolve(
            site.state
              ? { available: true, state: site.state }
              : { available: false, state: 'none' },
          )
        : Promise.resolve([]),
    post: (url: string, body: unknown) => {
      calls.push({ method: 'POST', url, body });
      if (url.endsWith('/connection/test'))
        return Promise.resolve(mode.passes ? RESULT_OK : RESULT_BAD);
      if (url.endsWith('/current/site')) {
        return Promise.resolve({ available: true, state: site.afterCreate });
      }
      return Promise.resolve({ id: 'c9' });
    },
    put: (url: string, body: unknown) => {
      calls.push({ method: 'PUT', url, body });
      return Promise.resolve({});
    },
  },
}));

import { CompanySetupForm } from '@/features/companies/components/CompanySetupForm';
import { ConnectCompanyStep } from '@/features/companies/components/ConnectCompanyStep';
import type { Company } from '@/features/companies/types/company.types';

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillDetails() {
  type(/^Company Name/, 'ZZ Test Company');
  type(/^Abbreviation/, 'TST');
  type(/^Registered Legal Name/, 'ZZ Test Company Private Limited');
  type(/^GSTIN/, '24AAPFU0939F2Z0');
  type(/^Address Line 1/, 'Plot 12, Ring Road');
  type(/^City/, 'Surat');
  type(/^Pincode/, '395003');
}

describe('Add a company: save first, connect after', () => {
  beforeEach(() => {
    calls.length = 0;
    mode.passes = true;
    site.state = null;
    site.afterCreate = 'creating';
  });
  afterEach(cleanup);

  it('asks only for the ERPNext site name, not for an address or a key', () => {
    render(
      <QueryClientProvider client={client()}>
        <CompanySetupForm />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText(/^ERPNext Site Name/)).toBeTruthy();
    expect(screen.queryByLabelText(/^API Key/)).toBeNull();
    expect(screen.queryByLabelText(/^API Secret/)).toBeNull();
    expect(screen.queryByLabelText(/^ERPNext Address/)).toBeNull();
  });

  it('saves the company with its site name, no connection, and hands the saved company on', async () => {
    const onCreated = vi.fn();
    render(
      <QueryClientProvider client={client()}>
        <CompanySetupForm onCreated={onCreated} />
      </QueryClientProvider>,
    );
    fillDetails();
    type(/^ERPNext Site Name/, 'tst.example.com');
    fireEvent.click(screen.getByRole('button', { name: /Save Company & Continue/ }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'c9' }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('/proxy/companies');
    const body = calls[0]!.body as Record<string, unknown>;
    expect(body.erpSiteName).toBe('tst.example.com');
    expect(body).not.toHaveProperty('connection');
  });

  it('says in plain words when the site name is missing or wrong', async () => {
    render(
      <QueryClientProvider client={client()}>
        <CompanySetupForm />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Save Company & Continue/ }));
    await screen.findByText('Enter the ERPNext site name');
    type(/^ERPNext Site Name/, 'not a site!');
    fireEvent.click(screen.getByRole('button', { name: /Save Company & Continue/ }));
    await screen.findByText(/can only have letters, digits, dots, hyphens and underscores/);
    expect(calls).toHaveLength(0);
  });
});

const WAITING: Company = {
  id: 'c9',
  name: 'ZZ Test Company',
  abbreviation: 'TST',
  legalName: 'ZZ Test Company Private Limited',
  gstin: '24AAPFU0939F2Z0',
  pan: 'AAPFU0939F',
  stateCode: '24',
  addressLine1: 'Plot 12',
  addressLine2: null,
  city: 'Surat',
  pincode: '395003',
  phone: null,
  email: null,
  booksStartDate: '2026-04-01',
  currency: 'INR',
  syncStatus: 'PENDING',
  syncError: null,
  accountingReady: false,
  accountingReadyAt: null,
  awaitingConnection: true,
  connection: {
    own: false,
    baseUrl: null,
    siteName: 'tst.example.com',
    keyHint: null,
    checkedAt: null,
  },
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

function fillConnection() {
  type(/^ERPNext Address/, 'https://erp.example.com');
  type(/^API Key/, 'key-123');
  type(/^API Secret/, 'secret-456');
}

describe('Connect a saved company to its ERPNext site', () => {
  beforeEach(() => {
    calls.length = 0;
    mode.passes = true;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const mount = () =>
    render(
      <QueryClientProvider client={client()}>
        <ConnectCompanyStep company={WAITING} />
      </QueryClientProvider>,
    );

  /** Waits past "Checking the ERPNext server" to the paste form. */
  const renderStep = async () => {
    mount();
    await screen.findByLabelText(/^Site Name/);
  };

  it('shows the planned site name, hides the secret, and says where the key comes from', async () => {
    await renderStep();
    expect((screen.getByLabelText(/^Site Name/) as HTMLInputElement).value).toBe('tst.example.com');
    expect((screen.getByLabelText(/^API Secret/) as HTMLInputElement).type).toBe('password');
    expect(screen.getByText(/Ask the same person for them/)).toBeTruthy();
  });

  it('does not send the person to ERPNext, whose key page a new site cannot show yet', async () => {
    await renderStep();
    expect(screen.queryByRole('button', { name: /Open ERPNext/ })).toBeNull();
  });

  it('tests the connection for this company on its own and lists each check', async () => {
    await renderStep();
    fillConnection();
    fireEvent.click(screen.getByRole('button', { name: 'Test Connection' }));
    await screen.findByText(/ERPNext answered/);
    expect(calls.map((c) => c.url)).toEqual(['/proxy/companies/current/connection/test']);
  });

  it('tests, then saves the connection, which starts the setup', async () => {
    await renderStep();
    fillConnection();
    fireEvent.click(screen.getByRole('button', { name: /Save & Set Up Company/ }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls[0]!.url).toBe('/proxy/companies/current/connection/test');
    const save = calls.find((c) => c.method === 'PUT')!;
    expect(save.url).toBe('/proxy/companies/current/connection');
    expect(save.body).toEqual({
      baseUrl: 'https://erp.example.com',
      siteName: 'tst.example.com',
      apiKey: 'key-123',
      apiSecret: 'secret-456',
    });
  });

  it('saves nothing when a check fails, and says why', async () => {
    mode.passes = false;
    await renderStep();
    fillConnection();
    fireEvent.click(screen.getByRole('button', { name: /Save & Set Up Company/ }));
    await screen.findByText(/did not accept this key and secret/);
    expect(screen.getByText('One thing to fix before saving')).toBeTruthy();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('asks for the fields in plain words when they are empty', async () => {
    await renderStep();
    fireEvent.click(screen.getByRole('button', { name: /Save & Set Up Company/ }));
    await screen.findByText('Enter the ERPNext address');
    expect(screen.getByText('Paste the API secret from ERPNext')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('offers one button where the server can create sites, with pasting a key kept aside', async () => {
    site.state = 'none';
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Create ERPNext Site' }));
    await screen.findByText(/usually takes a few minutes/);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['POST', '/proxy/companies/current/site'],
    ]);
    // Nothing secret is sent or asked for.
    expect(calls[0].body).toBeUndefined();
    expect(screen.queryByText(/I already have a site/)).toBeNull();
  });

  it('once the site is ready, connects it by itself, asking only once', async () => {
    site.state = 'ready';
    site.afterCreate = 'connected';
    mount();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/proxy/companies/current/site' });
  });

  it('says when creating failed and lets the person try again', async () => {
    site.state = 'failed';
    mount();
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be created/);
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(calls).toHaveLength(1));
  });
});
