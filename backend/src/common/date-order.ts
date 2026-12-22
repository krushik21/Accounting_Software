import { HttpStatus } from '@nestjs/common';
import { AppError, ErrorCode } from './error-codes.js';

const iso = (d: Date | string) => (typeof d === 'string' ? d : d.toISOString()).slice(0, 10);

/**
 * A document cannot be dated before the document it follows (a receipt before its order, a return
 * before the goods, a note before its invoice, a payment before the invoice it settles).
 */
export function assertNotBefore(docDate: Date | string, earlier: Date | string, message: string) {
  if (iso(docDate) < iso(earlier)) {
    throw new AppError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST);
  }
}

/** Today's date in India (the books run on Indian dates), as YYYY-MM-DD. */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** A document is dated today or earlier: a later date would put it in a period that has not happened yet. */
export function assertNotFuture(docDate: Date | string, label: string, now: Date = new Date()) {
  const d = typeof docDate === 'string' ? docDate.slice(0, 10) : docDate.toISOString().slice(0, 10);
  if (d > todayIst(now))
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      `${label} date ${d} is in the future. Use today's date or an earlier one`,
      HttpStatus.BAD_REQUEST,
    );
}
