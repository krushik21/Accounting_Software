import { NextResponse, type NextRequest } from 'next/server';
import { APP_ROUTES } from '@/constants/routes';
import { ACCESS_TOKEN_COOKIE, COMPANY_COOKIE, REFRESH_TOKEN_COOKIE } from '@/lib/session-cookies';

const PUBLIC_PATHS = [APP_ROUTES.LOGIN];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  const hasSessionCookie =
    Boolean(request.cookies.get(ACCESS_TOKEN_COOKIE)?.value) ||
    Boolean(request.cookies.get(REFRESH_TOKEN_COOKIE)?.value);

  const isPublicPath = PUBLIC_PATHS.some(
    (publicPath) => pathname === publicPath || pathname.startsWith(`${publicPath}/`),
  );

  if (!hasSessionCookie && !isPublicPath) {
    const loginUrl = new URL(APP_ROUTES.LOGIN, request.url);
    if (pathname !== '/') {
      loginUrl.searchParams.set('next', pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (hasSessionCookie && isPublicPath) {
    return NextResponse.redirect(new URL(APP_ROUTES.COMPANIES, request.url));
  }

  // Signed in but no company chosen yet: every page except the picker sends you to the picker.
  const hasCompany = Boolean(request.cookies.get(COMPANY_COOKIE)?.value);
  const isPicker =
    pathname === APP_ROUTES.COMPANIES || pathname.startsWith(`${APP_ROUTES.COMPANIES}/`);
  if (hasSessionCookie && !isPublicPath && !hasCompany && !isPicker) {
    return NextResponse.redirect(new URL(APP_ROUTES.COMPANIES, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
