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
