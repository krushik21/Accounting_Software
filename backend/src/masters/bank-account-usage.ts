import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * Is a company bank account already used by a payment or other entry? (REQ-MST-002, owner rule
 * 2026-12-15: name fields and account number lock once it is used.) Payments are not built yet,
 * so nothing uses an account today; the payments module replaces this check with a real one.
 */
@Injectable()
export class BankAccountUsage {
  async isInUse(_tx: Prisma.TransactionClient, _bankAccountId: string): Promise<boolean> {
    return false;
  }
}
