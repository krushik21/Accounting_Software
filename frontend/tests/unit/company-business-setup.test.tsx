import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const calls = vi.hoisted(() => [] as { method: string; url: string; body?: unknown }[]);
const world = vi.hoisted(() => ({
  /** What the bank account list reports for the new account, one answer per look (the last repeats). */
  bankLooks: ['SUCCESS'] as string[],
  looked: 0,
  /** Addresses that answer with a refusal. */
  refuse: [] as string[],
  groups: [] as unknown[],
  territories: [] as unknown[],
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/services/api/client/browser-api-client', () => ({
  unwrapApiResponse: <T,>(p: Promise<T>) => p,
  browserApiClient: {
    get: (url: string) => {
      if (url === '/proxy/masters/lists/CUSTOMER_GROUP') return Promise.resolve(world.groups);
      if (url === '/proxy/masters/lists/TERRITORY') return Promise.resolve(world.territories);
      if (url === '/proxy/masters/bank-accounts') {
        calls.push({ method: 'GET', url });
        const status = world.bankLooks[Math.min(world.looked, world.bankLooks.length - 1)];
        world.looked += 1;
        return Promise.resolve([
          { id: 'b1', syncStatus: status, syncError: 'Accounting engine rejected the request' },
        ]);
      }
      return Promise.resolve({});
    },
    post: (url: string, body: unknown) => {
      calls.push({ method: 'POST', url, body });
      if (world.refuse.includes(url))
        return Promise.reject(
          new ApiClientError({ message: 'Server said no.', status: 409, code: 'CONFLICT_STATE' }),
        );
      if (url === '/proxy/masters/bank-accounts') return Promise.resolve({ id: 'b1' });
      return Promise.resolve({});
    },
    put: (url: string, body: unknown) => {
      calls.push({ method: 'PUT', url, body });
      return Promise.resolve({});
    },
  },
}));

import { BusinessSetupStep } from '@/features/companies/components/BusinessSetupStep';
import type { Company } from '@/features/companies/types/company.types';
import { ApiClientError } from '@/services/api/api-error';

const COMPANY = { id: 'c9', name: 'ZZ Test Company' } as unknown as Company;
const entry = (id: string, name: string, type: string) => ({
  id,
  name,
  listType: type,
  isActive: true,
  syncStatus: 'SUCCESS',
});

const renderStep = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BusinessSetupStep company={COMPANY} />
    </QueryClientProvider>,
  );

/** The usual customer group shows once ERPNext's standard lists are in. */
const listsLoaded = () =>
  waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Default Customer Group' })).toHaveTextContent(
      'Commercial',
    ),
  );
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const typeBank = () => {
  type(/^Bank Name/, 'HDFC Bank');
  type(/^Account Number/, '50200012345678');
  type(/^Confirm Account Number/, '50200012345678');
  type(/^IFSC Code/, 'HDFC0001234');
};
const writes = () =>
  calls
    .filter((c) => c.method !== 'GET')
    .map((c) => `${c.method} ${c.url.replace('/proxy/masters/', '')}`);

describe('Finish business setup (optional step after the books are ready)', () => {
  beforeEach(() => {
    calls.length = 0;
    push.mockClear();
    world.bankLooks = ['SUCCESS'];
    world.looked = 0;
    world.refuse = [];
    world.groups = [
      entry('g0', 'All Customer Groups', 'CUSTOMER_GROUP'),
      entry('g1', 'Commercial', 'CUSTOMER_GROUP'),
      entry('g2', 'Individual', 'CUSTOMER_GROUP'),
    ];
    world.territories = [
      entry('t0', 'All Territories', 'TERRITORY'),
      entry('t1', 'India', 'TERRITORY'),
    ];
  });
  afterEach(cleanup);

  it("gets ERPNext's standard lists on opening and fills in the usual choices", async () => {
    renderStep();
    await waitFor(() => expect(writes()).toEqual(['POST lists/import-defaults']));
    await listsLoaded();
    expect(screen.getByRole('combobox', { name: 'Default Territory' })).toHaveTextContent('India');
    // ERPNext's own top-level groups are never offered as a choice.
    fireEvent.click(screen.getByRole('combobox', { name: 'Default Customer Group' }));
    const offered = screen.getAllByRole('option').map((o) => o.textContent);
    expect(offered).toEqual(['Not selected', 'Commercial', 'Individual']);
    expect((screen.getByLabelText(/^Payment Terms Name/) as HTMLInputElement).value).toBe('Net 30');
    expect((screen.getByLabelText(/^Credit Days/) as HTMLInputElement).value).toBe('30');
  });

  it('Skip for now goes to the dashboard and saves nothing', async () => {
    renderStep();
    await listsLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(push).toHaveBeenCalledWith('/dashboard');
    expect(writes()).toEqual(['POST lists/import-defaults']);
  });

  it('with no bank typed, saves the payment terms and the sales defaults only', async () => {
    renderStep();
    await listsLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(writes()).toEqual(['POST lists/import-defaults', 'POST payment-terms', 'PUT settings']);
    expect(calls.find((c) => c.url.endsWith('/payment-terms'))?.body).toEqual({
      name: 'Net 30',
      creditDays: 30,
      isDefault: true,
    });
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      defaultCustomerGroupId: 'g1',
      defaultTerritoryId: 't1',
    });
  });

  it('saves the bank first, then waits for ERPNext to have it, then the sales defaults', async () => {
    renderStep();
    await listsLoaded();
    typeBank();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(
      calls
        .filter((c) => c.url !== '/proxy/masters/lists/import-defaults')
        .map((c) => `${c.method} ${c.url.replace('/proxy/masters/', '')}`),
    ).toEqual([
      'POST bank-accounts',
      'POST payment-terms',
      'GET bank-accounts', // is it in ERPNext yet?
      'PUT settings', // only now, so the payment modes can be linked to the bank
    ]);
    expect(
      calls.find((c) => c.url.endsWith('/bank-accounts') && c.method === 'POST')?.body,
    ).toEqual({
      bankName: 'HDFC Bank',
      accountName: 'HDFC Bank A/c', // made from the bank name when not typed
      accountNumber: '50200012345678',
      ifsc: 'HDFC0001234',
      isDefault: true,
    });
  });

  it('keeps looking while the bank account is on its way to ERPNext', async () => {
    world.bankLooks = ['PENDING', 'SUCCESS'];
    renderStep();
    await listsLoaded();
    typeBank();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    expect(await screen.findByText('Sending the bank account to ERPNext…')).toBeInTheDocument();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'), { timeout: 5000 });
    expect(world.looked).toBe(2);
  }, 10000);

  it('a half-filled bank is explained field by field and nothing is saved', async () => {
    renderStep();
    await listsLoaded();
    type(/^Bank Name/, 'HDFC Bank');
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    expect(await screen.findByText(/Account number must be 9–18 digits only/)).toBeInTheDocument();
    expect(screen.getByText(/IFSC must be 11 characters/)).toBeInTheDocument();
    expect(writes()).toEqual(['POST lists/import-defaults']);
    expect(push).not.toHaveBeenCalled();
  });

  it('a bank ERPNext refuses is explained, and Try again does not save anything twice', async () => {
    world.bankLooks = ['FAILED'];
    renderStep();
    await listsLoaded();
    typeBank();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The bank account is saved, but ERPNext did not accept it');
    expect(alert).toHaveTextContent('Accounting did not accept this');
    expect(push).not.toHaveBeenCalled();

    world.bankLooks = ['SUCCESS']; // fixed meanwhile
    world.looked = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(writes().filter((w) => w === 'POST bank-accounts')).toHaveLength(1);
    expect(writes().filter((w) => w === 'POST payment-terms')).toHaveLength(1);
    expect(writes().filter((w) => w === 'PUT settings')).toHaveLength(1);
  });

  it("shows the server's own words when a save is refused, and Skip still works", async () => {
    world.refuse = ['/proxy/masters/payment-terms'];
    renderStep();
    await listsLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server said no.');
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('when the standard lists cannot be fetched it says so and the step can still be skipped', async () => {
    world.refuse = ['/proxy/masters/lists/import-defaults'];
    renderStep();
    expect(await screen.findByText(/Could not get ERPNext's standard groups/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('payment terms must be valid: credit days are 0 to 365', async () => {
    renderStep();
    await listsLoaded();
    type(/^Credit Days/, '400');
    fireEvent.click(screen.getByRole('button', { name: 'Save & Open Dashboard' }));
    expect(await screen.findByText('Credit days cannot exceed 365')).toBeInTheDocument();
    expect(writes()).toEqual(['POST lists/import-defaults']);
  });
});
