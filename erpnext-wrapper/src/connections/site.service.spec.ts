import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '../common/error-codes.js';
import { SiteService } from './site.service.js';

function make(helperUrl = 'http://helper.test') {
  const saved: unknown[] = [];
  const connections = {
    save: async (tenantId: string, dto: unknown) => {
      saved.push([tenantId, dto]);
      return { baseUrl: 'http://a.localhost:8080', siteName: 'a.localhost', keyHint: '…CRET' };
    },
  };
  const config = {
    get: (key: string) => (key === 'SITE_HELPER_URL' ? helperUrl : 't'.repeat(32)),
  };
  return { service: new SiteService(config as never, connections as never), saved };
}

/** Answers like the helper: each entry is [status, body]. */
function helper(...answers: [number, unknown][]) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url.replace('http://helper.test', '')}`);
    const [status, body] = answers.shift()!;
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

describe('Creating a company site (REQ-COM-017)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is switched off without a helper', async () => {
    const { service } = make('');
    expect(await service.status('c1', 'a.localhost')).toEqual({ available: false, state: 'none' });
    await expect(service.create('c1', 'a.localhost')).rejects.toMatchObject({
      code: ErrorCode.CONFLICT_STATE,
    });
  });

  it('only reports while the site is being created', async () => {
    const calls = helper([202, { state: 'creating' }]);
    const { service, saved } = make();
    expect(await service.create('c1', 'a.localhost')).toEqual({
      available: true,
      state: 'creating',
    });
    expect(calls).toEqual(['POST /sites']);
    expect(saved).toEqual([]);
  });

  it('saves the key of a ready site and never returns it', async () => {
    helper(
      [202, { state: 'ready' }],
      [200, { baseUrl: 'http://a.localhost:8080', apiKey: 'KEY', apiSecret: 'SECRET' }],
    );
    const { service, saved } = make();
    const result = await service.create('c1', 'a.localhost');
    expect(result.state).toBe('connected');
    expect(JSON.stringify(result)).not.toContain('SECRET');
    expect(saved).toEqual([
      [
        'c1',
        {
          baseUrl: 'http://a.localhost:8080',
          siteName: 'a.localhost',
          apiKey: 'KEY',
          apiSecret: 'SECRET',
        },
      ],
    ]);
  });

  it("passes on the helper's reason for a name that is taken", async () => {
    helper([409, { message: 'This site name is already taken. Use another one.' }]);
    await expect(make().service.create('c2', 'a.localhost')).rejects.toMatchObject({
      code: ErrorCode.CONFLICT_STATE,
      message: 'This site name is already taken. Use another one.',
    });
  });

  it('hides the button when the helper is switched off', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    expect(await make().service.status('c1', 'a.localhost')).toEqual({
      available: false,
      state: 'none',
    });
  });
});
