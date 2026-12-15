import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { exportPKCS8, generateKeyPair, jwtVerify, type CryptoKey } from 'jose';
import { ErrorCode } from '../common/error-codes.js';
import { AccountingEngineClient } from './accounting-engine.client.js';

describe('AccountingEngineClient', () => {
  let publicKey: CryptoKey;
  let config: ConfigService;
  const realFetch = global.fetch;

  beforeAll(async () => {
    const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
    publicKey = pair.publicKey;
    const pem = (await exportPKCS8(pair.privateKey)).replace(/\n/g, '\\n');
    const values: Record<string, unknown> = {
      ACCOUNTING_ENGINE_URL: 'http://wrapper.test/api/v1/',
      ACCOUNTING_ENGINE_TIMEOUT_MS: 1000,
      ACCOUNTING_ENGINE_AUDIENCE: 'erpnext-wrapper',
      SERVICE_ID: 'main-backend',
      SERVICE_PRIVATE_KEY: pem,
      DEFAULT_TENANT_ID: 'dev-tenant',
    };
    config = { get: (k: string) => values[k] } as unknown as ConfigService;
  });
  afterEach(() => (global.fetch = realFetch));

  const ok = (data: unknown) =>
    new Response(JSON.stringify({ success: true, data, meta: {} }), { status: 200 });

  it('sends a valid signed token plus tenant, correlation and idempotency headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ status: 'ready', checks: {} }));
    global.fetch = fetchMock;
    const client = new AccountingEngineClient(config as never);
    await client.request(
      'POST',
      '/things',
      { correlationId: 'c-1', tenantId: 't-9', actingUserId: 'u-1', idempotencyKey: 'k-1' },
      { a: 1 },
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://wrapper.test/api/v1/things');
    expect(init.headers['X-Tenant-Id']).toBe('t-9');
    expect(init.headers['X-Correlation-Id']).toBe('c-1');
    expect(init.headers['Idempotency-Key']).toBe('k-1');
    const token = init.headers.Authorization.replace('Bearer ', '');
    const { payload } = await jwtVerify(token, publicKey, {
      issuer: 'main-backend',
      audience: 'erpnext-wrapper',
    });
    expect(payload).toMatchObject({ tid: 't-9', uid: 'u-1' });
    expect(payload.jti).toBeTruthy();
    expect((payload.exp as number) - (payload.iat as number)).toBeLessThanOrEqual(120);
  });

  it('uses the default tenant when none is given', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({}));
    global.fetch = fetchMock;
    await new AccountingEngineClient(config as never).ready({ correlationId: 'c' });
    expect(fetchMock.mock.calls[0][1].headers['X-Tenant-Id']).toBe('dev-tenant');
  });

  it('passes through a standard Wrapper error code', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'ENGINE_VALIDATION_ERROR', message: 'bad' },
          }),
          { status: 422 },
        ),
      );
    await expect(
      new AccountingEngineClient(config as never).ready({ correlationId: 'c' }),
    ).rejects.toMatchObject({
      code: ErrorCode.ENGINE_VALIDATION_ERROR,
      httpStatus: 422,
    });
  });

  it('maps an unreachable Wrapper to a retryable ACCOUNTING_ENGINE_ERROR', async () => {
    global.fetch = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'TypeError' }));
    await expect(
      new AccountingEngineClient(config as never).ready({ correlationId: 'c' }),
    ).rejects.toMatchObject({
      code: ErrorCode.ACCOUNTING_ENGINE_ERROR,
      retryable: true,
    });
  });
});
