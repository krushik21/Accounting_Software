import { NextResponse } from 'next/server';
import { getServerEnv } from '@/config/environment';
import { clearSessionCookies, getSessionTokens } from '@/lib/session-cookies';

export async function POST() {
  const { accessToken } = await getSessionTokens();
  const { backendApiUrl } = getServerEnv();

  if (accessToken) {
    try {
      await fetch(`${backendApiUrl}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      // Best-effort revocation; cookies are still cleared locally.
    }
  }

  const response = NextResponse.json({
    success: true,
    data: { loggedOut: true },
    meta: { correlationId: '' },
  });
  clearSessionCookies(response);
  return response;
}
