import { describe, it, expect, afterEach, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { callContext } from '../connections/connection.context.js';
import { ErpNextClient, mapErpNextError, summariseErpNextError } from './erpnext.client.js';

const config = (over: Record<string, unknown> = {}) => {
  const values: Record<string, unknown> = {
    ERPNEXT_BASE_URL: 'http://erp.test/',
    ERPNEXT_SITE_NAME: 'accounting.localhost',
    ERPNEXT_API_KEY: 'k',
    ERPNEXT_API_SECRET: 's',
    ERPNEXT_TIMEOUT_MS: 1000,
    ...over,
  };
  return { get: (k: string) => values[k] } as unknown as ConfigService;
};

describe('ErpNextClient', () => {
  const realFetch = global.fetch;
  afterEach(() => (global.fetch = realFetch));

  it('ping calls /api/method/ping without credentials', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ message: 'pong' }), { status: 200 }));
    global.fetch = fetchMock;
    await expect(new ErpNextClient(config() as never).ping()).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://erp.test/api/method/ping');
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('sends the token header on authenticated calls', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ message: 'wrapper@x' }), { status: 200 }));
    global.fetch = fetchMock;
    await expect(new ErpNextClient(config() as never).getLoggedUser()).resolves.toBe('wrapper@x');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('token k:s');
  });

  it.each([
    [0, false],
    [1, true],
  ])(
    'isSetupComplete reads the erpnext flag (%i) from the Installed Applications single doc',
    async (flag, expected) => {
      const data = {
        installed_applications: [
          { app_name: 'frappe', is_setup_complete: 1 },
          { app_name: 'erpnext', is_setup_complete: flag },
        ],
      };
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ data }), { status: 200 }));
      global.fetch = fetchMock;
      await expect(new ErpNextClient(config() as never).isSetupComplete()).resolves.toBe(expected);
      expect(fetchMock.mock.calls[0][0]).toBe(
        'http://erp.test/api/resource/Installed%20Applications/Installed%20Applications',
      );
    },
  );

  it('completeSetupWizard posts args to setup_complete', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ message: { status: 'ok' } }), { status: 200 }),
      );
    global.fetch = fetchMock;
    await new ErpNextClient(
      config({ ERPNEXT_SETUP_TIMEOUT_MS: 5000 }) as never,
    ).completeSetupWizard({
      country: 'India',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'http://erp.test/api/method/frappe.desk.page.setup_wizard.setup_wizard.setup_complete',
    );
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ args: { country: 'India' } });
  });

  it('refuses authenticated calls when credentials are missing', async () => {
    global.fetch = vi.fn();
    await expect(
      new ErpNextClient(config({ ERPNEXT_API_KEY: '' }) as never).getLoggedUser(),
    ).rejects.toMatchObject({
      code: ErrorCode.ENGINE_UNAVAILABLE,
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('maps network failure to a retryable ENGINE_UNAVAILABLE', async () => {
    global.fetch = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'TypeError' }));
    await expect(new ErpNextClient(config() as never).ping()).rejects.toMatchObject({
      code: ErrorCode.ENGINE_UNAVAILABLE,
      retryable: true,
    });
  });

  it('maps timeout to TIMEOUT', async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('t'), { name: 'TimeoutError' }));
    await expect(new ErpNextClient(config() as never).ping()).rejects.toMatchObject({
      code: ErrorCode.TIMEOUT,
    });
  });

  it.each([
    [401, ErrorCode.ENGINE_UNAVAILABLE],
    [403, ErrorCode.ENGINE_PERMISSION_DENIED],
    [404, ErrorCode.NOT_FOUND],
    [417, ErrorCode.ENGINE_VALIDATION_ERROR],
    [503, ErrorCode.ENGINE_UNAVAILABLE],
  ])('maps ERPNext %i to %s', (status, code) => {
    const err = mapErpNextError(status);
    expect(err).toBeInstanceOf(WrapperError);
    expect(err.code).toBe(code);
  });
});

describe('summariseErpNextError', () => {
  it('extracts exception type and first message, without HTML', () => {
    const body = JSON.stringify({
      exc_type: 'ValidationError',
      _server_messages: JSON.stringify([
        JSON.stringify({ message: 'Abbreviation <b>SKT</b> already used' }),
      ]),
    });
    expect(summariseErpNextError(body)).toBe('ValidationError: Abbreviation SKT already used');
  });
  it('copes with non-JSON bodies', () => {
    expect(summariseErpNextError('<html>Bad gateway</html>')).toContain('Bad gateway');
  });

  it('sends each company to its own site and key; a company with none is refused', async () => {
    const own = {
      baseUrl: 'http://own.test',
      siteName: 'own.localhost',
      apiKey: 'ok',
      apiSecret: 'os',
    };
    const store = {
      forTenant: async (t: string) => (t === 'a' ? own : null),
      usesSharedDefault: async (t: string) => t === 'old',
    };
    const client = new ErpNextClient(config() as never, store as never);
    const fetchMock = vi
      .fn()
      .mockImplementation(
        async () => new Response(JSON.stringify({ message: 'u' }), { status: 200 }),
      );
    global.fetch = fetchMock;
    await callContext.run({ tenantId: 'a' }, () => client.getLoggedUser());
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://own.test/api/method/frappe.auth.get_logged_user',
    );
    expect(fetchMock.mock.calls[0][1].headers['X-Frappe-Site-Name']).toBe('own.localhost');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('token ok:os');
    // a company registered before own sites existed still uses the default site
    await callContext.run({ tenantId: 'old' }, () => client.getLoggedUser());
    expect(fetchMock.mock.calls[1][0]).toBe(
      'http://erp.test/api/method/frappe.auth.get_logged_user',
    );
    // a new company with no connection never falls back to the shared site
    await expect(
      callContext.run({ tenantId: 'new' }, () => client.getLoggedUser()),
    ).rejects.toThrow(/no accounting connection/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
