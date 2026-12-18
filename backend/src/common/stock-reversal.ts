import { HttpStatus } from '@nestjs/common';
import { AppError, ErrorCode } from './error-codes.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { StockVoucherType } from '../generated/prisma/enums.js';
import { lockStock } from './stock-lock.js';

/**
 * Undoes a cancelled document's stock lines by writing opposite lines (the history is never
 * deleted). When the cancel would take goods out of stock (cancelling a receipt) the balance must
 * cover it, unless the company allows negative stock.
 */
export async function reverseStock(
  tx: Prisma.TransactionClient,
  voucherType: StockVoucherType,
  voucherId: string,
  negativeStockAllowed: boolean,
): Promise<void> {
  const lines = await tx.stockLedgerEntry.findMany({
    where: { voucherType, voucherId, isReversal: false },
  });
  const already = await tx.stockLedgerEntry.count({ where: { voucherType, voucherId, isReversal: true } });
  if (already > 0) return; // already reversed
  for (const l of lines) {
    const delta = -Number(l.qtyDelta);
    await lockStock(tx, l.companyId, l.itemId, l.warehouseId);
    if (delta < 0 && !negativeStockAllowed) {
      const bal = await tx.stockLedgerEntry.aggregate({
        where: {
          companyId: l.companyId,
          itemId: l.itemId,
          warehouseId: l.warehouseId,
          uomId: l.uomId,
          lotNumber: l.lotNumber,
        },
        _sum: { qtyDelta: true },
      });
      const avail = Number(bal._sum.qtyDelta ?? 0);
      if (-delta > avail) {
        throw new AppError(
          ErrorCode.CONFLICT_STATE,
          `Cannot cancel: ${-delta} would be taken out of stock but only ${avail} is left (already sold or returned)`,
          HttpStatus.CONFLICT,
        );
      }
    }
    await tx.stockLedgerEntry.create({
      data: {
        companyId: l.companyId,
        itemId: l.itemId,
        warehouseId: l.warehouseId,
        uomId: l.uomId,
        lotNumber: l.lotNumber,
        voucherType,
        voucherId,
        qtyDelta: delta,
        rate: l.rate,
        postingDate: l.postingDate,
        isReversal: true,
      },
    });
  }
}
