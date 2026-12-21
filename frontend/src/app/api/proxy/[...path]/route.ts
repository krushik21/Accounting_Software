import { NextResponse, type NextRequest } from 'next/server';
import { getServerEnv } from '@/config/environment';
import {
  clearSessionCookies,
  getSelectedCompanyId,
  getSessionTokens,
  setSessionCookies,
  type TokenPair,
} from '@/lib/session-cookies';
import { refreshSession } from '@/lib/refresh-session';

async function forwardToBackend(
  request: NextRequest,
  targetUrl: string,
  accessToken?: string,
  bodyBuffer?: ArrayBuffer,
  companyId?: string,
): Promise<Response> {
  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  if (companyId) headers.set('x-company-id', companyId);

  return fetch(targetUrl, {
    method: request.method,
    headers,
    body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
    cache: 'no-store',
  });
}

async function handleProxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const { backendApiUrl } = getServerEnv();
  const search = request.nextUrl.search;
  const targetUrl = `${backendApiUrl}/${path.join('/')}${search}`;

  const { accessToken, refreshToken } = await getSessionTokens();
  const companyId = await getSelectedCompanyId();
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

  let backendRes = await forwardToBackend(request, targetUrl, accessToken, bodyBuffer, companyId);
  let refreshedTokens: TokenPair | null = null;

  if (backendRes.status === 401 && refreshToken) {
    refreshedTokens = await refreshSession(backendApiUrl, refreshToken);
    if (refreshedTokens) {
      backendRes = await forwardToBackend(
        request,
        targetUrl,
        refreshedTokens.accessToken,
        bodyBuffer,
        companyId,
      );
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
