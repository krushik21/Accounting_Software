import type { Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

export interface WantedStock {
  itemId: string;
  uomId: string;
  qty: number | string | { toString(): string };
  lotNumber?: string | null;
}

/** Plain words for a user who needs to know which item is short, where, and by how much. */
export async function shortageMessage(
  tx: Tx,
  itemId: string,
  warehouseId: string,
  available: number,
  wanted: number,
): Promise<string> {
  const [item, wh] = await Promise.all([
    tx.item.findUnique({ where: { id: itemId }, select: { itemCode: true, itemName: true } }),
    tx.masterListEntry.findUnique({ where: { id: warehouseId }, select: { name: true } }),
  ]);
  const what = item ? `${item.itemCode} ${item.itemName}` : 'this item';
  const where = wh ? ` in ${wh.name}` : '';
  return `Not enough stock of ${what}${where}: ${available} available, ${wanted} needed. Receive the goods first, or reduce the quantity.`;
}

/**
 * The first line (lines of the same item, unit and lot are added together) that asks for more than
 * the warehouse holds, as a message; null when everything is available.
 */
export async function firstStockShortage(
  tx: Tx,
  companyId: string,
  warehouseId: string,
  lines: WantedStock[],
): Promise<string | null> {
  const wanted = new Map<string, { line: WantedStock; qty: number }>();
  for (const l of lines) {
    const key = `${l.itemId}|${l.uomId}|${l.lotNumber ?? ''}`;
    const cur = wanted.get(key);
    const q = Number(l.qty.toString());
    wanted.set(key, { line: l, qty: (cur?.qty ?? 0) + q });
  }
  for (const { line, qty } of wanted.values()) {
    const stock = await tx.stockLedgerEntry.aggregate({
      where: {
        companyId,
        itemId: line.itemId,
        warehouseId,
        uomId: line.uomId,
        ...(line.lotNumber ? { lotNumber: line.lotNumber } : {}),
      },
      _sum: { qtyDelta: true },
    });
    const avail = Number(stock._sum.qtyDelta ?? 0);
    if (qty > avail) return shortageMessage(tx, line.itemId, warehouseId, avail, qty);
  }
  return null;
}
