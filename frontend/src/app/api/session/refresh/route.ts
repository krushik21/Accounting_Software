import { NextResponse } from 'next/server';
import { getServerEnv } from '@/config/environment';
import {
  clearSessionCookies,
  getSessionTokens,
  setSessionCookies,
  type TokenPair,
} from '@/lib/session-cookies';
import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@/types/api.types';

export async function POST() {
  const { refreshToken } = await getSessionTokens();
  if (!refreshToken) {
    const res = NextResponse.json(
      {
        success: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'No active session',
          details: [],
          retryable: false,
        },
        meta: { correlationId: '' },
      },
      { status: 401 },
    );
    clearSessionCookies(res);
    return res;
  }

  try {
    const { backendApiUrl } = getServerEnv();
    const refreshRes = await fetch(`${backendApiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    const json = (await refreshRes.json()) as
      | ApiSuccessEnvelope<TokenPair>
      | ApiErrorEnvelope;

    if (!refreshRes.ok || !json.success) {
      const res = NextResponse.json(json, { status: refreshRes.status });
      clearSessionCookies(res);
      return res;
    }

    const res = NextResponse.json({
      success: true,
      data: { refreshed: true },
      meta: json.meta,
    });
    setSessionCookies(res, json.data);
    return res;
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Unable to refresh session',
          details: [],
          retryable: true,
        },
        meta: { correlationId: '' },
      },
      { status: 500 },
    );
  }
}
