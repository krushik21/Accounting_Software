import { HttpStatus } from '@nestjs/common';
import { AppError, ErrorCode } from './error-codes.js';
import type { Prisma } from '../generated/prisma/client.js';
import { lockStock } from './stock-lock.js';
import { shortageMessage } from './stock-check.js';
import { requireLots } from './lot-check.js';

type Tx = Prisma.TransactionClient;

export interface InvoiceStockLine {
  itemId: string;
  uomId: string;
  qty: number | string | { toString(): string };
  rate: number | string | { toString(): string };
  lotNumber?: string | null;
}

/**
 * Lines of a bill / invoice that move stock themselves: goods (not services) with no receipt / delivery
 * behind them. A line made from a receipt / delivery moves nothing here, because that document already did.
 */
export async function directStockLines<T extends { itemId: string }>(
  tx: Tx,
  lines: T[],
  hasSource: (l: T) => boolean,
): Promise<T[]> {
  const open = lines.filter((l) => !hasSource(l));
  if (!open.length) return [];
  const goods = await tx.item.findMany({
    where: { id: { in: [...new Set(open.map((l) => l.itemId))] }, itemType: 'GOODS' },
    select: { id: true },
  });
  const ok = new Set(goods.map((g) => g.id));
  return open.filter((l) => ok.has(l.itemId));
}

/** The warehouse for those lines must be a real, active warehouse of this company. */
export async function requireInvoiceWarehouse(tx: Tx, warehouseId: string | null | undefined) {
  if (!warehouseId)
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'Pick the warehouse: this document has goods with no receipt / delivery note behind them, so it moves the stock itself',
      HttpStatus.BAD_REQUEST,
    );
  const w = await tx.masterListEntry.findUnique({ where: { id: warehouseId } });
  if (!w || w.listType !== 'WAREHOUSE')
    throw new AppError(ErrorCode.NOT_FOUND, 'Warehouse not found', HttpStatus.NOT_FOUND);
  if (!w.isActive)
    throw new AppError(ErrorCode.CONFLICT_STATE, `Warehouse "${w.name}" is disabled`, HttpStatus.CONFLICT);
  return w;
}

/**
 * Writes the stock lines of a direct bill (direction +1, goods come in) or invoice (direction -1, goods
 * go out). Going out needs the balance to cover it unless the company allows negative stock.
 */
export async function postInvoiceStock(
  tx: Tx,
  o: {
    companyId: string;
    voucherType: 'PURCHASE_INVOICE' | 'SALES_INVOICE';
    voucherId: string;
    warehouseId: string;
    postingDate: Date;
    direction: 1 | -1;
    lines: InvoiceStockLine[];
    negativeStockAllowed: boolean;
  },
): Promise<void> {
  await requireLots(tx, {
    companyId: o.companyId,
    warehouseId: o.warehouseId,
    direction: o.direction > 0 ? 'in' : 'out',
    lines: o.lines,
  });
  for (const l of o.lines) {
    const qty = Number(l.qty.toString());
    const lot = l.lotNumber ?? '';
    await lockStock(tx, o.companyId, l.itemId, o.warehouseId);
    if (o.direction < 0 && !o.negativeStockAllowed) {
      const bal = await tx.stockLedgerEntry.aggregate({
        where: {
          companyId: o.companyId,
          itemId: l.itemId,
          warehouseId: o.warehouseId,
          uomId: l.uomId,
          ...(lot ? { lotNumber: lot } : {}),
        },
        _sum: { qtyDelta: true },
      });
      const avail = Number(bal._sum.qtyDelta ?? 0);
      if (qty > avail)
        throw new AppError(
          ErrorCode.CONFLICT_STATE,
          await shortageMessage(tx, l.itemId, o.warehouseId, avail, qty),
          HttpStatus.CONFLICT,
        );
    }
    await tx.stockLedgerEntry.create({
      data: {
        companyId: o.companyId,
        itemId: l.itemId,
        warehouseId: o.warehouseId,
        uomId: l.uomId,
        lotNumber: lot,
        voucherType: o.voucherType,
        voucherId: o.voucherId,
        qtyDelta: o.direction * qty,
        rate: Number(l.rate.toString()),
        postingDate: o.postingDate,
      },
    });
  }
}

/**
 * Quantity of one order line that direct bills / invoices (made straight from the order, no receipt /
 * delivery) have already taken into / out of stock. Drafts count too: they will do it on submit.
 * A receipt / delivery for the same line would count the same goods a second time.
 */
export async function directlyBilledQty(
  tx: Tx,
  side: 'purchase' | 'sales',
  orderLineId: string,
): Promise<number> {
  const live = { notIn: ['CANCELLED', 'DELETED'] as ('CANCELLED' | 'DELETED')[] };
  const agg =
    side === 'purchase'
      ? await tx.purchaseInvoiceItem.aggregate({
          _sum: { qty: true },
          where: {
            poItemId: orderLineId,
            prItemId: null,
            item: { itemType: 'GOODS' },
            purchaseInvoice: { status: live },
          },
        })
      : await tx.salesInvoiceItem.aggregate({
          _sum: { qty: true },
          where: {
            soItemId: orderLineId,
            dlnItemId: null,
            item: { itemType: 'GOODS' },
            salesInvoice: { status: live },
          },
        });
  return Number(agg._sum.qty ?? 0);
}

/** Said when a receipt / delivery (or a direct bill / invoice) would count the same goods twice. */
export function alreadyCountedMessage(side: 'purchase' | 'sales', byBill: number, left: number): string {
  const doc = side === 'purchase' ? 'bill' : 'invoice';
  const move = side === 'purchase' ? 'receipt' : 'delivery note';
  return `${byBill} of this order line ${side === 'purchase' ? 'already came into stock' : 'already went out of stock'} through ${side === 'purchase' ? 'a' : 'an'} ${doc} made straight from the order. Only ${Math.max(0, left)} is left for a ${move}. Make the ${doc} from the ${move} instead, so stock moves once`;
}
