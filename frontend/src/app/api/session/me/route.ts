import { NextResponse } from 'next/server';
import { getServerEnv } from '@/config/environment';
import {
  clearSessionCookies,
  getSessionTokens,
  setSessionCookies,
  type TokenPair,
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
    const refreshRes = await fetch(`${backendApiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (refreshRes.ok) {
      const refreshJson = (await refreshRes.json()) as ApiSuccessEnvelope<TokenPair>;
      if (refreshJson.success) {
        const meRes = await fetchMe(backendApiUrl, refreshJson.data.accessToken);
        const meJson = (await meRes.json()) as ApiSuccessEnvelope<AuthUser> | ApiErrorEnvelope;
        const response = NextResponse.json(meJson, { status: meRes.status });
        setSessionCookies(response, refreshJson.data);
        return response;
      }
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
