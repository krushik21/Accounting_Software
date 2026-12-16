import { NextResponse, type NextRequest } from 'next/server';
import { getServerEnv } from '@/config/environment';
import { setSessionCookies, type TokenPair } from '@/lib/session-cookies';
import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@/types/api.types';
import type { AuthUser } from '@/types/common.types';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      rememberMe?: boolean;
    };
    const { backendApiUrl } = getServerEnv();

    const loginRes = await fetch(`${backendApiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: body.email, password: body.password }),
    });

    const loginJson = (await loginRes.json()) as
      | ApiSuccessEnvelope<TokenPair>
      | ApiErrorEnvelope;

    if (!loginRes.ok || !loginJson.success) {
      return NextResponse.json(loginJson, { status: loginRes.status });
    }

    const tokens = loginJson.data;
    const meRes = await fetch(`${backendApiUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });

    let user: AuthUser | null = null;
    if (meRes.ok) {
      const meJson = (await meRes.json()) as ApiSuccessEnvelope<AuthUser>;
      if (meJson.success) {
        user = meJson.data;
      }
    }

    const response = NextResponse.json({
      success: true,
      data: { user },
      meta: loginJson.meta,
    });
    setSessionCookies(response, tokens, Boolean(body.rememberMe));
    return response;
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Unable to sign in right now. Please try again.',
          details: [],
          retryable: true,
        },
        meta: { correlationId: '' },
      },
      { status: 500 },
    );
  }
}
