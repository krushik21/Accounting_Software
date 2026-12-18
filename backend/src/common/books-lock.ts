import { HttpStatus } from '@nestjs/common';
import { AppError, ErrorCode } from './error-codes.js';
import type { Prisma } from '../generated/prisma/client.js';
import { booksLockProblem } from './cancel-rules.js';

/** Refuses to add or cancel a document dated inside the locked period (company setting booksLockedUntil). */
export async function assertBooksOpen(
  tx: Prisma.TransactionClient,
  companyId: string,
  docDate: Date | string,
  what: string,
): Promise<void> {
  const s = await tx.companySettings.findUnique({
    where: { companyId },
    select: { booksLockedUntil: true },
  });
  const problem = booksLockProblem(s?.booksLockedUntil, docDate, what);
  if (problem) throw new AppError(ErrorCode.CONFLICT_STATE, problem, HttpStatus.CONFLICT);
}
