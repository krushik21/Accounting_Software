import { NextResponse } from 'next/server';
import { refreshSession } from '@/lib/refresh-session';
import { getServerEnv } from '@/config/environment';
import {
  clearSessionCookies,
  getSessionTokens,
  setSessionCookies,
} from '@/lib/session-cookies';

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
    const tokens = await refreshSession(backendApiUrl, refreshToken);
    if (!tokens) {
      const res = NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHENTICATED',
            message: 'Session expired or logged out; please log in again',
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

    const res = NextResponse.json({
      success: true,
      data: { refreshed: true },
      meta: { correlationId: '' },
    });
    setSessionCookies(res, tokens);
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
