import { describe, it, expect, beforeAll } from 'vitest';
import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { exportSPKI, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { randomUUID } from 'node:crypto';
import { WrapperError } from '../common/error-codes.js';
import { ServiceAuthGuard } from './service-auth.guard.js';

function ctx(headers: Record<string, string>, isPublic = false) {
  const req = { header: (n: string) => headers[n.toLowerCase()], service: undefined as unknown };
  const reflector = { getAllAndOverride: () => isPublic } as unknown as Reflector;
  const context = {
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { req, reflector, context };
}

describe('ServiceAuthGuard (ADR-012)', () => {
  let privateKey: CryptoKey;
  let otherKey: CryptoKey;
  let config: ConfigService;

  beforeAll(async () => {
    const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519' });
    privateKey = pair.privateKey;
    otherKey = (await generateKeyPair('EdDSA', { crv: 'Ed25519' })).privateKey;
    process.env.SERVICE_AUTH_PUBLIC_KEY_MAIN_BACKEND = await exportSPKI(pair.publicKey);
    const values: Record<string, unknown> = {
      SERVICE_AUTH_ALLOWED_ISSUERS: ['main-backend'],
      SERVICE_AUTH_AUDIENCE: 'erpnext-wrapper',
    };
    config = { get: (k: string) => values[k] } as unknown as ConfigService;
  });

  const sign = (
    opts: { key?: CryptoKey; iss?: string; aud?: string; exp?: string; tid?: string } = {},
  ) =>
    new SignJWT({ tid: opts.tid ?? 'tenant-1' })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer(opts.iss ?? 'main-backend')
      .setAudience(opts.aud ?? 'erpnext-wrapper')
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? '2m')
      .setJti(randomUUID())
      .sign(opts.key ?? privateKey);

  const run = async (headers: Record<string, string>, isPublic = false) => {
    const { req, reflector, context } = ctx(headers, isPublic);
    const guard = new ServiceAuthGuard(reflector, config as never);
    return { ok: await guard.canActivate(context), req };
  };

  it('allows public routes without a token', async () => {
    expect((await run({}, true)).ok).toBe(true);
  });

  it('accepts a valid token and exposes the caller identity', async () => {
    const { ok, req } = await run({
      authorization: `Bearer ${await sign()}`,
      'x-tenant-id': 'tenant-1',
    });
    expect(ok).toBe(true);
    expect(req.service).toEqual({
      serviceId: 'main-backend',
      tenantId: 'tenant-1',
      actingUserId: undefined,
    });
  });

  it.each([
    ['missing token', async () => ({})],
    [
      'wrong signing key',
      async () => ({ authorization: `Bearer ${await sign({ key: otherKey })}` }),
    ],
    [
      'unknown issuer',
      async () => ({ authorization: `Bearer ${await sign({ iss: 'someone-else' })}` }),
    ],
    [
      'wrong audience',
      async () => ({ authorization: `Bearer ${await sign({ aud: 'other-service' })}` }),
    ],
    ['expired token', async () => ({ authorization: `Bearer ${await sign({ exp: '-1s' })}` })],
    [
      'tenant header mismatch',
      async () => ({ authorization: `Bearer ${await sign()}`, 'x-tenant-id': 'tenant-2' }),
    ],
  ])('rejects %s', async (_name, headers) => {
    await expect(run(await headers())).rejects.toBeInstanceOf(WrapperError);
  });
});
