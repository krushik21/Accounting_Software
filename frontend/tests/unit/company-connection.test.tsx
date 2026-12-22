import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as { method: string; url: string; body: unknown }[]);
const mode = vi.hoisted(() => ({ passes: true }));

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
    get: () => Promise.resolve([]),
    post: (url: string, body: unknown) => {
      calls.push({ method: 'POST', url, body });
      if (url.endsWith('/connection/test'))
        return Promise.resolve(mode.passes ? RESULT_OK : RESULT_BAD);
      return Promise.resolve({ id: 'c9' });
    },
    put: (url: string, body: unknown) => {
      calls.push({ method: 'PUT', url, body });
      return Promise.resolve({});
    },
  },
}));

import { CompanySetupForm } from '@/features/companies/components/CompanySetupForm';

const renderForm = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CompanySetupForm />
    </QueryClientProvider>,
  );

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillEverything() {
  type(/^Company Name/, 'ZZ Test Company');
  type(/^Abbreviation/, 'TST');
  type(/^Registered Legal Name/, 'ZZ Test Company Private Limited');
  type(/^GSTIN/, '24AAPFU0939F2Z0');
  type(/^Address Line 1/, 'Plot 12, Ring Road');
  type(/^City/, 'Surat');
  type(/^Pincode/, '395003');
  type(/^ERPNext Address/, 'https://erp.example.com');
  type(/^Site Name/, 'tst.localhost');
  type(/^API Key/, 'key-123');
  type(/^API Secret/, 'secret-456');
}

describe('Create company: accounting connection', () => {
  beforeEach(() => {
    calls.length = 0;
    mode.passes = true;
  });
  afterEach(cleanup);

  it('asks for the ERPNext address, site, key and secret, with a how-to', () => {
    renderForm();
    expect(screen.getByText('Accounting Connection')).toBeTruthy();
    expect(screen.getByText('How do I get these from ERPNext?')).toBeTruthy();
    expect((screen.getByLabelText(/^API Secret/) as HTMLInputElement).type).toBe('password');
  });

  it('tests the connection on its own and lists each check', async () => {
    renderForm();
    fillEverything();
    fireEvent.click(screen.getByRole('button', { name: 'Test Connection' }));
    await screen.findByText(/ERPNext answered/);
    expect(calls.map((c) => c.url)).toEqual(['/proxy/companies/connection/test']);
  });

  it('tests before creating, then creates the company with the connection', async () => {
    renderForm();
    fillEverything();
    fireEvent.click(screen.getByRole('button', { name: /Create Company/ }));
    await waitFor(() => expect(calls.some((c) => c.url === '/proxy/companies')).toBe(true));
    expect(calls[0].url).toBe('/proxy/companies/connection/test');
    const create = calls.find((c) => c.url === '/proxy/companies')!.body as {
      connection: Record<string, string>;
    };
    expect(create.connection).toEqual({
      baseUrl: 'https://erp.example.com',
      siteName: 'tst.localhost',
      apiKey: 'key-123',
      apiSecret: 'secret-456',
    });
  });

  it('does not create the company when a check fails, and says why', async () => {
    mode.passes = false;
    renderForm();
    fillEverything();
    fireEvent.click(screen.getByRole('button', { name: /Create Company/ }));
    await screen.findByText(/did not accept this key and secret/);
    expect(screen.getByText('One thing to fix before saving')).toBeTruthy();
    expect(calls.some((c) => c.url === '/proxy/companies')).toBe(false);
  });

  it('asks for the connection fields in plain words when they are empty', async () => {
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: /Create Company/ }));
    await screen.findByText('Enter the ERPNext address');
    expect(screen.getByText('Paste the API secret from ERPNext')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});
