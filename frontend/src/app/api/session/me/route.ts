import { NextResponse } from 'next/server';
import { refreshSession } from '@/lib/refresh-session';
import { getServerEnv } from '@/config/environment';
import {
  clearSessionCookies,
  getSessionTokens,
  setSessionCookies,
} from '@/lib/session-cookies';
import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@/types/api.types';
import type { AuthUser } from '@/types/common.types';

async function fetchMe(backendApiUrl: string, token: string) {
  return fetch(`${backendApiUrl}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
}

export async function GET() {
  const { accessToken, refreshToken } = await getSessionTokens();
  const { backendApiUrl } = getServerEnv();

  if (!accessToken && !refreshToken) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Not signed in',
          details: [],
          retryable: false,
        },
        meta: { correlationId: '' },
      },
      { status: 401 },
    );
  }

  if (accessToken) {
    const meRes = await fetchMe(backendApiUrl, accessToken);
    if (meRes.ok) {
      const json = (await meRes.json()) as ApiSuccessEnvelope<AuthUser>;
      return NextResponse.json(json, { status: 200 });
    }
  }

  if (refreshToken) {
    const tokens = await refreshSession(backendApiUrl, refreshToken);
    if (tokens) {
      const meRes = await fetchMe(backendApiUrl, tokens.accessToken);
      const meJson = (await meRes.json()) as ApiSuccessEnvelope<AuthUser> | ApiErrorEnvelope;
      const response = NextResponse.json(meJson, { status: meRes.status });
      setSessionCookies(response, tokens);
      return response;
    }
  }

  const unauthorized = NextResponse.json(
    {
      success: false,
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Session expired. Please sign in again.',
        details: [],
        retryable: false,
      },
      meta: { correlationId: '' },
    },
    { status: 401 },
  );
  clearSessionCookies(unauthorized);
  return unauthorized;
}
