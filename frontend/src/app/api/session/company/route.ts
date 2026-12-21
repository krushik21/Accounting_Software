import { NextResponse, type NextRequest } from 'next/server';
import { COMPANY_COOKIE, getSelectedCompanyId, setCompanyCookie } from '@/lib/session-cookies';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ok = (data: unknown) =>
  NextResponse.json({ success: true, data, meta: { correlationId: '' } });

/** Which company this browser is working in (null before one is chosen). */
export async function GET() {
  return ok({ companyId: (await getSelectedCompanyId()) ?? null });
}

/** Remember the chosen company; every later call carries it to the backend. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { companyId?: string };
  if (!body.companyId || !UUID.test(body.companyId)) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Choose a company from the list.',
          details: [],
          retryable: false,
        },
        meta: { correlationId: '' },
      },
      { status: 400 },
    );
  }
  const response = ok({ companyId: body.companyId });
  setCompanyCookie(response, body.companyId);
  return response;
}

/** Forget the company (used when signing out). */
export async function DELETE() {
  const response = ok({ companyId: null });
  response.cookies.delete(COMPANY_COOKIE);
  return response;
}
