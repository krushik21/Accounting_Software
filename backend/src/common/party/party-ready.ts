import { HttpStatus } from '@nestjs/common';
import { AppError, ErrorCode } from '../error-codes.js';

/**
 * No sales or purchase document for a party that accounting does not have yet. A party that
 * reached accounting once stays usable while a later edit is being sent.
 */
export function requireInAccounting(
  noun: 'Customer' | 'Supplier',
  party: { name: string; erpName: string | null },
): void {
  if (party.erpName) return;
  throw new AppError(
    ErrorCode.CONFLICT_STATE,
    `${noun} "${party.name}" is not in accounting yet: wait until it shows Synced, or correct the error shown on it`,
    HttpStatus.CONFLICT,
  );
}

/** The same rule for items: no new document line for one accounting does not have yet. */
export function requireItemInAccounting(item: { itemCode: string; erpName: string | null }): void {
  if (item.erpName) return;
  throw new AppError(
    ErrorCode.CONFLICT_STATE,
    `Item "${item.itemCode}" is not in accounting yet: wait until it shows Synced, or correct the error shown on it`,
    HttpStatus.CONFLICT,
  );
}

/**
 * Imports are not built, so a bill from an overseas supplier is refused. Everything that leads to
 * that bill is refused with it, or goods could come in that can never be billed.
 */
export function refuseImport(supplier: { gstCategory: string | null }) {
  if (supplier.gstCategory === 'OVERSEAS') {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'Purchases from overseas suppliers (imports) are not supported yet',
      HttpStatus.BAD_REQUEST,
    );
  }
}
