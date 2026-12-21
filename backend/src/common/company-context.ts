import { AsyncLocalStorage } from 'node:async_hooks';
import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { Company, PrismaClient } from '../generated/prisma/client.js';
import { AppError, ErrorCode } from './error-codes.js';

/**
 * Which company the admin is working in. The frontend sends its id in this header on every call;
 * it is kept for the length of the request so services need no extra argument.
 */
export const COMPANY_HEADER = 'x-company-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const store = new AsyncLocalStorage<{ companyId?: string }>();

export function companyContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const raw = req.headers[COMPANY_HEADER];
  const id = typeof raw === 'string' && UUID.test(raw) ? raw.toLowerCase() : undefined;
  store.run({ companyId: id }, next);
}

/** Id sent by the caller, if any (not yet checked against the database). */
export function selectedCompanyId(): string | undefined {
  return store.getStore()?.companyId;
}

type Db = Pick<PrismaClient, 'company'>;

/**
 * The company this request works in.
 * - A company id was sent: that company (null when it does not exist).
 * - None sent and exactly one company exists: that one (keeps single-company setups working).
 * - None sent and several exist: the caller must pick one first.
 */
export async function selectedCompany(db: Db): Promise<Company | null> {
  const id = selectedCompanyId();
  if (id) return db.company.findUnique({ where: { id } });
  const all = await db.company.findMany({ take: 2, orderBy: { createdAt: 'asc' } });
  if (all.length > 1) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'Choose a company first: there is more than one',
      HttpStatus.BAD_REQUEST,
    );
  }
  return all[0] ?? null;
}
