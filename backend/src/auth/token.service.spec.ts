import { describe, it, expect } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import { TokenService, TOKEN_AUDIENCE, TOKEN_ISSUER } from './token.service.js';

const SECRET = 'unit-test-secret-unit-test-secret-1234';
function service(ttl = 900, secret = SECRET) {
  const values: Record<string, unknown> = {
    AUTH_JWT_SECRET: secret,
    AUTH_ACCESS_TOKEN_TTL_SECONDS: ttl,
    AUTH_REFRESH_TOKEN_TTL_DAYS: 7,
  };
  return new TokenService({ get: (k: string) => values[k] } as unknown as ConfigService<
    never,
    true
  >);
}

describe('TokenService (REQ-AUTH-003, ADR-009)', () => {
  it('signs and verifies a 15-minute access token', async () => {
    const t = service();
    expect(t.accessTtlSeconds).toBe(900);
    expect(t.refreshTtlMs).toBe(7 * 24 * 3600 * 1000);
    const token = await t.signAccess({ sub: 'u1', sid: 's1', role: 'ADMIN' });
    expect(await t.verifyAccess(token)).toEqual({ sub: 'u1', sid: 's1', role: 'ADMIN' });
  });

  it('rejects a token signed with another secret', async () => {
    const token = await service(900, 'another-secret-another-secret-123456').signAccess({
      sub: 'u1',
      sid: 's1',
      role: 'ADMIN',
    });
    expect(await service().verifyAccess(token)).toBeNull();
  });

  it('rejects an expired token', async () => {
    const key = new TextEncoder().encode(SECRET);
    const past = Math.floor(Date.now() / 1000) - 3600;
    const token = await new SignJWT({ sid: 's1', role: 'ADMIN', typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt(past - 900)
      .setExpirationTime(past)
      .sign(key);
    expect(await service().verifyAccess(token)).toBeNull();
  });

  it('rejects garbage', async () => {
    expect(await service().verifyAccess('not-a-jwt')).toBeNull();
  });

  it('creates random refresh tokens and hashes them (only the hash is stored)', () => {
    const t = service();
    const a = t.newRefreshToken();
    const b = t.newRefreshToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(t.hashRefreshToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(t.hashRefreshToken(a)).not.toContain(a);
  });
});
