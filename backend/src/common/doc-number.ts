import type { Prisma } from '../generated/prisma/client.js';

/**
 * Next document code such as PINV-0007. The counter row is incremented atomically inside the
 * caller's transaction: two users saving at once get different numbers, a rolled-back save gives
 * its number back, and a number is never reused after a document is deleted.
 */
export async function nextDocCode(
  tx: Prisma.TransactionClient,
  companyId: string,
  prefix: string,
): Promise<string> {
  const rows = await tx.$queryRaw<{ last_number: number }[]>`
    INSERT INTO document_counters (company_id, prefix, last_number)
    VALUES (${companyId}::uuid, ${prefix}, 1)
    ON CONFLICT (company_id, prefix)
    DO UPDATE SET last_number = document_counters.last_number + 1
    RETURNING last_number`;
  return formatDocCode(prefix, rows[0].last_number);
}

export function formatDocCode(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, '0')}`;
}
