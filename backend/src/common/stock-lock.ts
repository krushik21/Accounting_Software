import type { Prisma } from '../generated/prisma/client.js';

/**
 * Serialises stock checks per item and warehouse. A stock-reducing document reads the balance and
 * then writes a ledger line; without a lock two such documents submitted at once can both see the
 * last unit. The lock lasts until the surrounding transaction ends.
 */
export async function lockStock(
  tx: Prisma.TransactionClient,
  companyId: string,
  itemId: string,
  warehouseId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock:${companyId}:${itemId}:${warehouseId}`}))`;
}
