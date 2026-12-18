import type { TokenPair } from '@/lib/session-cookies';
import type { ApiSuccessEnvelope } from '@/types/api.types';

/**
 * The backend rotates the refresh token: the old one works exactly once. When the access token
 * expires, a page sends several requests at once and each would try to refresh with the same old
 * token; only one wins and the rest used to fail with "Login required" (and cleared the cookies).
 *
 * Here all requests carrying the same old token share ONE refresh call, and the result is kept for
 * a short grace period so a request that was already in flight with the old cookie still gets the
 * new pair. The grace only helps the holder of the old token, for seconds.
 */
const GRACE_MS = 30_000;
const inflight = new Map<string, { at: number; promise: Promise<TokenPair | null> }>();

export async function refreshSession(
  backendApiUrl: string,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenPair | null> {
  const now = Date.now();
  for (const [k, v] of inflight) if (now - v.at > GRACE_MS) inflight.delete(k);

  const hit = inflight.get(refreshToken);
  if (hit) return hit.promise;

  const promise = (async () => {
    try {
      const res = await fetchImpl(`${backendApiUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as ApiSuccessEnvelope<TokenPair>;
      return json.success ? json.data : null;
    } catch {
      return null;
    }
  })();
  inflight.set(refreshToken, { at: now, promise });
  // A failed refresh must not be remembered: the next request should be able to try again.
  void promise.then((r) => {
    if (!r) inflight.delete(refreshToken);
  });
  return promise;
}

export function resetRefreshCache() {
  inflight.clear();
}
