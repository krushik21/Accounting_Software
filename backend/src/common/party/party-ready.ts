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
