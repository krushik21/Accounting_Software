import { NextResponse, type NextRequest } from 'next/server';
import { getServerEnv } from '@/config/environment';
import {
  clearSessionCookies,
  getSessionTokens,
  setSessionCookies,
  type TokenPair,
} from '@/lib/session-cookies';
import type { ApiSuccessEnvelope } from '@/types/api.types';

async function forwardToBackend(
  request: NextRequest,
  targetUrl: string,
  accessToken?: string,
  bodyBuffer?: ArrayBuffer,
): Promise<Response> {
  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);

  return fetch(targetUrl, {
    method: request.method,
    headers,
    body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
    cache: 'no-store',
  });
}

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const { backendApiUrl } = getServerEnv();
  const search = request.nextUrl.search;
  const targetUrl = `${backendApiUrl}/${path.join('/')}${search}`;

  const { accessToken, refreshToken } = await getSessionTokens();
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

  let backendRes = await forwardToBackend(request, targetUrl, accessToken, bodyBuffer);
  let refreshedTokens: TokenPair | null = null;

  if (backendRes.status === 401 && refreshToken) {
    const refreshRes = await fetch(`${backendApiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (refreshRes.ok) {
      const refreshJson = (await refreshRes.json()) as ApiSuccessEnvelope<TokenPair>;
      if (refreshJson.success) {
        refreshedTokens = refreshJson.data;
        backendRes = await forwardToBackend(
          request,
          targetUrl,
          refreshedTokens.accessToken,
          bodyBuffer,
        );
      }
    }
  }

  const responseText = await backendRes.text();
  const nextResponse = new NextResponse(responseText, {
    status: backendRes.status,
    headers: {
      'content-type': backendRes.headers.get('content-type') ?? 'application/json',
    },
  });

  if (refreshedTokens) {
    setSessionCookies(nextResponse, refreshedTokens);
  } else if (backendRes.status === 401) {
    clearSessionCookies(nextResponse);
  }

  return nextResponse;
}

export {
  handleProxy as GET,
  handleProxy as POST,
  handleProxy as PUT,
  handleProxy as PATCH,
  handleProxy as DELETE,
};
