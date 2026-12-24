import { HttpStatus } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError, ErrorCode } from './error-codes.js';

/**
 * An advance is the part of a receipt or supplier payment that is not against any bill. It is set
 * against bills later, on another receipt or payment (an "advance use"); no money moves then.
 */

export type AdvanceUseInput = { advanceId: string; billId: string; amount: number };
export type AdvanceSide = 'sales' | 'purchase';

const SIDES = {
  sales: {
    payment: 'customerPayment',
    use: 'customerAdvanceUse',
    alloc: 'customerPaymentAllocation',
    allocPayment: 'customerPaymentId',
    bill: 'salesInvoice',
    billId: 'salesInvoiceId',
    party: 'customerId',
  },
  purchase: {
    payment: 'supplierPayment',
    use: 'supplierAdvanceUse',
    alloc: 'supplierPaymentAllocation',
    allocPayment: 'supplierPaymentId',
    bill: 'purchaseInvoice',
    billId: 'purchaseInvoiceId',
    party: 'supplierId',
  },
} as const;

// The two sides have the same shape under different names; one body reads them by name.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const paise = (n: unknown) => Math.round(Number(n) * 100);
const fail = (message: string, status = HttpStatus.BAD_REQUEST) =>
  new AppError(
    status === HttpStatus.CONFLICT ? ErrorCode.CONFLICT_STATE : ErrorCode.VALIDATION_FAILED,
    message,
    status,
  );

/** One advance against one bill, only once at a time: undoing it in accounting takes all of it. */
async function requireNotYetUsed(
  db: Db,
  side: AdvanceSide,
  advance: { id: string; code: string },
  bill: { id: string; code: string },
  selfId?: string,
) {
  const n = SIDES[side];
  const used = await db[n.use].findFirst({
    where: {
      advanceId: advance.id,
      [n.billId]: bill.id,
      payment: { status: 'SUBMITTED' },
      ...(selfId ? { paymentId: { not: selfId } } : {}),
    },
    include: { payment: { select: { code: true } } },
  });
  const direct = await db[n.alloc].findFirst({
    where: { [n.allocPayment]: advance.id, [n.billId]: bill.id },
  });
  const where = used?.payment.code ?? (direct ? advance.code : null);
  if (where) {
    throw fail(
      `${advance.code} is already set against ${bill.code} (in ${where}): cancel that first, then enter the whole amount once`,
      HttpStatus.CONFLICT,
    );
  }
}

/** Checks the advances a draft wants to use, and that no bill gets more than it still owes. */
export async function checkAdvanceUses(
  tx: Prisma.TransactionClient,
  side: AdvanceSide,
  o: {
    partyId: string;
    postingDate: string;
    uses: AdvanceUseInput[];
    /** What the money (and TDS) on this same receipt / payment settles, per bill. */
    settledByMoney: Map<string, number>;
  },
) {
  const db = tx as Db;
  const n = SIDES[side];
  const byBill = new Map<string, number>();
  const byAdvance = new Map<string, number>();
  const seen = new Set<string>();
  for (const u of o.uses) {
    const advance = await db[n.payment].findUnique({ where: { id: u.advanceId } });
    if (!advance || advance[n.party] !== o.partyId) throw fail('That advance is not this party’s');
    if (advance.status !== 'SUBMITTED' || advance.syncStatus !== 'SUCCESS') {
      throw fail(`${advance.code} is not yet accepted by accounting`, HttpStatus.CONFLICT);
    }
    if (side === 'purchase' && advance.tdsCategoryId) {
      throw fail(
        `TDS was cut on ${advance.code}: it is set against the supplier's next TDS bill by itself`,
      );
    }
    const bill = await db[n.bill].findUnique({ where: { id: u.billId } });
    if (!bill || bill[n.party] !== o.partyId) throw fail('That bill is not this party’s');
    if (bill.status !== 'SUBMITTED') throw fail(`${bill.code} is not submitted`, HttpStatus.CONFLICT);
    const key = `${advance.id}:${bill.id}`;
    if (seen.has(key)) throw fail(`${advance.code} is entered twice against ${bill.code}`);
    seen.add(key);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    if (o.postingDate < day(advance.postingDate) || o.postingDate < day(bill.postingDate)) {
      throw fail(`The date cannot be before ${advance.code} or ${bill.code}`);
    }
    await requireNotYetUsed(db, side, advance, bill);

    byBill.set(bill.id, (byBill.get(bill.id) ?? 0) + paise(u.amount));
    const due = paise(bill.outstandingAmount) - paise(o.settledByMoney.get(bill.id) ?? 0);
    if (byBill.get(bill.id)! > due) throw fail(`More is set against ${bill.code} than it still owes`);
    byAdvance.set(advance.id, (byAdvance.get(advance.id) ?? 0) + paise(u.amount));
    const left = paise(advance.advanceAmount) - paise(advance.advanceUsed);
    if (byAdvance.get(advance.id)! > left) {
      throw fail(`Only ${(left / 100).toFixed(2)} of ${advance.code} is left to use`);
    }
  }
}

/** On submit: the bills are settled and the advances used up. Checked again after writing. */
export async function applyAdvanceUses(
  tx: Prisma.TransactionClient,
  side: AdvanceSide,
  paymentId: string,
) {
  const db = tx as Db;
  const n = SIDES[side];
  const uses = await db[n.use].findMany({ where: { paymentId } });
  for (const u of uses) {
    // Add first, then check: two submitted at once cannot both pass.
    const advance = await db[n.payment].update({
      where: { id: u.advanceId },
      data: { advanceUsed: { increment: u.amount } },
    });
    if (advance.status !== 'SUBMITTED' || paise(advance.advanceUsed) > paise(advance.advanceAmount)) {
      throw fail(`${advance.code} no longer has that much left`, HttpStatus.CONFLICT);
    }
    const bill = await db[n.bill].update({
      where: { id: u[n.billId] },
      data: { paidAmount: { increment: u.amount }, outstandingAmount: { decrement: u.amount } },
    });
    if (paise(bill.outstandingAmount) < 0) {
      throw fail(`More is set against ${bill.code} than it still owes`, HttpStatus.CONFLICT);
    }
    await requireNotYetUsed(db, side, advance, bill, paymentId);
  }
}

/** On cancel of a submitted one: the bills owe it again and the advances get it back. */
export async function undoAdvanceUses(
  tx: Prisma.TransactionClient,
  side: AdvanceSide,
  paymentId: string,
) {
  const db = tx as Db;
  const n = SIDES[side];
  for (const u of await db[n.use].findMany({ where: { paymentId } })) {
    await db[n.payment].update({
      where: { id: u.advanceId },
      data: { advanceUsed: { decrement: u.amount } },
    });
    await db[n.bill].update({
      where: { id: u[n.billId] },
      data: { paidAmount: { decrement: u.amount }, outstandingAmount: { increment: u.amount } },
    });
  }
}

/**
 * A submitted TDS bill takes up advances that had TDS cut under the same section, oldest first,
 * so that accounting does not cut TDS on that money a second time.
 */
export async function setAdvancesOnBill(
  tx: Prisma.TransactionClient,
  bill: {
    id: string;
    supplierId: string;
    tdsCategoryId: string;
    postingDate: Date;
    totalAmount: unknown;
  },
): Promise<number> {
  const open = await tx.supplierPayment.findMany({
    where: {
      supplierId: bill.supplierId,
      tdsCategoryId: bill.tdsCategoryId,
      status: 'SUBMITTED',
      syncStatus: 'SUCCESS',
      postingDate: { lte: bill.postingDate },
    },
    orderBy: [{ postingDate: 'asc' }, { code: 'asc' }],
  });
  let due = paise(bill.totalAmount);
  let set = 0;
  for (const a of open) {
    const take = Math.min(due, paise(a.advanceAmount) - paise(a.advanceUsed));
    if (take <= 0) continue;
    const after = await tx.supplierPayment.update({
      where: { id: a.id },
      data: { advanceUsed: { increment: take / 100 } },
    });
    if (paise(after.advanceUsed) > paise(after.advanceAmount)) {
      throw fail(`${a.code} no longer has that much left`, HttpStatus.CONFLICT);
    }
    await tx.supplierBillAdvance.create({
      data: { purchaseInvoiceId: bill.id, advanceId: a.id, amount: take / 100 },
    });
    due -= take;
    set += take;
  }
  return set / 100;
}

/** On cancel of the bill: the advances get their money back. Returns how much that was. */
export async function releaseBillAdvances(
  tx: Prisma.TransactionClient,
  purchaseInvoiceId: string,
): Promise<number> {
  const rows = await tx.supplierBillAdvance.findMany({ where: { purchaseInvoiceId } });
  for (const r of rows) {
    await tx.supplierPayment.update({
      where: { id: r.advanceId },
      data: { advanceUsed: { decrement: r.amount } },
    });
  }
  await tx.supplierBillAdvance.deleteMany({ where: { purchaseInvoiceId } });
  return rows.reduce((t, r) => t + paise(r.amount), 0) / 100;
}
