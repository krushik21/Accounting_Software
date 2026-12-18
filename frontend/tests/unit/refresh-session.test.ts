import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshSession, resetRefreshCache } from '@/lib/refresh-session';

const pair = { accessToken: 'a2', refreshToken: 'r2' };
const ok = () =>
  Promise.resolve(new Response(JSON.stringify({ success: true, data: pair }), { status: 200 }));

describe('refreshSession', () => {
  beforeEach(() => resetRefreshCache());

  it('shares one refresh call between parallel requests with the same token', async () => {
    const f = vi.fn(ok);
    const results = await Promise.all([
      refreshSession('http://b', 'r1', f as unknown as typeof fetch),
      refreshSession('http://b', 'r1', f as unknown as typeof fetch),
      refreshSession('http://b', 'r1', f as unknown as typeof fetch),
    ]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r?.accessToken === 'a2')).toBe(true);
  });

  it('gives a late request with the old token the same new pair', async () => {
    const f = vi.fn(ok);
    await refreshSession('http://b', 'r1', f as unknown as typeof fetch);
    const late = await refreshSession('http://b', 'r1', f as unknown as typeof fetch);
    expect(late?.refreshToken).toBe('r2');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('does not remember a failed refresh', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockImplementation(ok);
    expect(await refreshSession('http://b', 'r1', f as unknown as typeof fetch)).toBeNull();
    await Promise.resolve();
    expect(
      (await refreshSession('http://b', 'r1', f as unknown as typeof fetch))?.accessToken,
    ).toBe('a2');
  });
});
