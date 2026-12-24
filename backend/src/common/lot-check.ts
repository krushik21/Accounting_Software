import { HttpStatus } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError, ErrorCode } from './error-codes.js';

/**
 * Items tracked by lot must name one, and goods can only go out of a lot the warehouse has received.
 * The forms ask for this; this is the check for anything sent straight to the server.
 */
export async function requireLots(
  tx: Prisma.TransactionClient,
  o: {
    companyId: string;
    warehouseId: string;
    direction: 'in' | 'out';
    lines: { itemId: string; lotNumber?: string | null }[];
  },
): Promise<void> {
  if (!o.lines.length) return;
  const tracked = await tx.item.findMany({
    where: { id: { in: [...new Set(o.lines.map((l) => l.itemId))] }, trackLots: true },
    select: { id: true, itemCode: true, itemName: true },
  });
  const byId = new Map(tracked.map((i) => [i.id, i]));
  for (const line of o.lines) {
    const item = byId.get(line.itemId);
    if (!item) continue;
    const what = `${item.itemCode} ${item.itemName}`;
    const lotNumber = line.lotNumber?.trim();
    if (!lotNumber)
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        `${what} is tracked by lot: give the lot number`,
        HttpStatus.BAD_REQUEST,
      );
    if (o.direction === 'in') continue;
    const received = await tx.stockLedgerEntry.count({
      where: { companyId: o.companyId, itemId: line.itemId, warehouseId: o.warehouseId, lotNumber: line.lotNumber! },
    });
    if (!received)
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        `The warehouse has no lot "${lotNumber}" of ${what}`,
        HttpStatus.CONFLICT,
      );
  }
}
