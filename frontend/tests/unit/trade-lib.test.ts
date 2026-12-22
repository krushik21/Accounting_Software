import { describe, expect, it } from 'vitest';
import { KINDS } from '@/features/trade/config';
import { blankLine, checkLines } from '@/features/trade/forms/LinesEditor';
import {
  billingState,
  cancelBlockReason,
  closedLabel,
  hasReturnable,
  isLive,
  pendingQty,
  qtyRound,
  returnableQty,
  returnState,
} from '@/features/trade/lib';
import type { DocLine, TradeDoc } from '@/features/trade/types';

const line = (qty: string, done: string): DocLine =>
  ({ id: 'l', itemId: 'i', uomId: 'u', qty, receivedQty: done }) as unknown as DocLine;

describe('trade helpers', () => {
  it('works out the pending quantity without float noise', () => {
    expect(pendingQty(line('10', '2.4'), 'receivedQty')).toBe(7.6);
    expect(qtyRound(0.1 + 0.2)).toBe(0.3);
  });

  it('treats draft and cancelled documents as not live', () => {
    expect(isLive({ status: 'DRAFT' } as TradeDoc)).toBe(false);
    expect(isLive({ status: 'CANCELLED' } as TradeDoc)).toBe(false);
    expect(isLive({ status: 'SUBMITTED' } as TradeDoc)).toBe(true);
  });

  it('purchases and sales have the same six steps', () => {
    expect(KINDS.purchase.map((k) => k.key)).toEqual(KINDS.sales.map((k) => k.key));
    expect(KINDS.purchase.map((k) => k.path)).toEqual([
      'purchase-orders',
      'purchase-receipts',
      'purchase-returns',
      'purchase-invoices',
      'debit-notes',
      'supplier-payments',
    ]);
    expect(KINDS.sales.map((k) => k.path)).toEqual([
      'sales-orders',
      'delivery-notes',
      'sales-returns',
      'sales-invoices',
      'credit-notes',
      'customer-payments',
    ]);
  });
});

describe('checkLines', () => {
  const ok = { ...blankLine(), itemId: 'i', uomId: 'u', qty: '2.5', rate: '10' };

  it('accepts a complete line', () => {
    expect(checkLines([ok], { needRate: true }).ok).toBe(true);
  });

  it('flags each kind of mistake on the line', () => {
    const bad = (p: object) => checkLines([{ ...ok, ...p }], { needRate: true });
    expect(bad({ itemId: '' }).lines[0]!.error).toMatch(/item/);
    expect(bad({ qty: '0' }).lines[0]!.error).toMatch(/Quantity/);
    expect(bad({ qty: '1.2345' }).ok).toBe(false);
    expect(bad({ rate: '' }).lines[0]!.error).toMatch(/rate/);
    expect(bad({ qty: '5', max: 3 }).lines[0]!.error).toMatch(/3/);
  });

  it('asks for a lot number on lot-tracked items', () => {
    const r = checkLines([ok], { needRate: true, needLot: () => true });
    expect(r.ok).toBe(false);
    expect(
      checkLines([{ ...ok, lotNumber: 'L1' }], { needRate: true, needLot: () => true }).ok,
    ).toBe(true);
  });
});

describe('cancelBlockReason', () => {
  const line = (over: Record<string, unknown> = {}) =>
    ({
      id: 'l1',
      itemId: 'i',
      uomId: 'u',
      qty: 10,
      item: { id: 'i', itemCode: 'A', itemName: 'A' },
      uom: { id: 'u', name: 'm' },
      ...over,
    }) as never;
  const doc = (over: Record<string, unknown>) =>
    ({ id: 'd', code: 'X', status: 'SUBMITTED', ...over }) as never;

  it('blocks an order that has goods received or a bill against it', () => {
    expect(
      cancelBlockReason({ key: 'order' }, doc({ status: 'RECEIVED', items: [line()] })),
    ).toMatch(/already received/);
    expect(cancelBlockReason({ key: 'order' }, doc({ items: [line({ billedQty: 2 })] }))).toMatch(
      /cancel it first/,
    );
    expect(cancelBlockReason({ key: 'order' }, doc({ items: [line()] }))).toBeNull();
  });

  it('blocks a receipt / delivery that has a return or a bill', () => {
    expect(
      cancelBlockReason({ key: 'movement' }, doc({ items: [line({ returnedQty: 1 })] })),
    ).toMatch(/return exists/);
    expect(
      cancelBlockReason({ key: 'movement' }, doc({ items: [line({ billedQty: 1 })] })),
    ).toMatch(/bill or invoice/);
    expect(cancelBlockReason({ key: 'movement' }, doc({ items: [line()] }))).toBeNull();
  });

  it('allows a bill only on the day it was made, with no payment and no note', () => {
    const today = new Date().toISOString();
    const old = new Date(Date.now() - 3 * 86400000).toISOString();
    expect(
      cancelBlockReason({ key: 'invoice' }, doc({ createdAt: today, items: [line()] })),
    ).toBeNull();
    expect(cancelBlockReason({ key: 'invoice' }, doc({ createdAt: old, items: [line()] }))).toMatch(
      /only on the day/,
    );
    expect(
      cancelBlockReason(
        { key: 'invoice' },
        doc({ createdAt: today, paidAmount: 5, items: [line()] }),
      ),
    ).toMatch(/payment/);
    expect(
      cancelBlockReason(
        { key: 'invoice' },
        doc({ createdAt: today, items: [line({ debitedQty: 1 })] }),
      ),
    ).toMatch(/note exists/);
  });
});

describe('closedLabel', () => {
  const rline = (over: Record<string, unknown> = {}) =>
    ({
      id: 'r1',
      itemId: 'i',
      uomId: 'u',
      qty: 10,
      item: { id: 'i', itemCode: 'A', itemName: 'A' },
      uom: { id: 'u', name: 'm' },
      ...over,
    }) as never;
  const receipt = (billed: number) =>
    ({
      id: 'r',
      code: 'PR-1',
      status: 'SUBMITTED',
      items: [rline({ billedQty: billed })],
    }) as never;
  const bill = (outstanding: number) =>
    ({
      id: 'b',
      code: 'PINV-1',
      status: 'SUBMITTED',
      outstandingAmount: outstanding,
      items: [rline({ id: 'b1', prItemId: 'r1' })],
    }) as never;

  it('says how far a receipt has got', () => {
    expect(closedLabel(receipt(0), [], false)).toBe('not billed yet');
    expect(closedLabel(receipt(4), [], false)).toBe('partly billed');
    expect(closedLabel(receipt(10), [bill(500)], false)).toBe('billed');
    expect(closedLabel(receipt(10), [bill(0)], false)).toBe('billed and paid');
  });

  it('uses invoiced / received words for a delivery', () => {
    expect(closedLabel(receipt(10), [], true)).toBe('invoiced');
  });
});

describe('returnable goods', () => {
  const rl = (over: Record<string, unknown>) =>
    ({
      id: 'l',
      itemId: 'i',
      uomId: 'u',
      qty: 10,
      item: { id: 'i', itemCode: 'A', itemName: 'A' },
      uom: { id: 'u', name: 'm' },
      ...over,
    }) as never;
  const d = (...lines: never[]) =>
    ({ id: 'd', code: 'X', status: 'SUBMITTED', items: lines }) as never;

  it('a receipt that is fully billed is not offered for a return', () => {
    expect(hasReturnable(d(rl({ billedQty: 10 })))).toBe(false);
    expect(hasReturnable(d(rl({ billedQty: 6, returnedQty: 4 })))).toBe(false);
    expect(hasReturnable(d(rl({ billedQty: 4 })))).toBe(true);
    expect(hasReturnable(d(rl({})))).toBe(true);
  });

  it('only the unbilled, unreturned part can be returned', () => {
    expect(returnableQty(rl({ billedQty: 4, returnedQty: 2 }))).toBe(4);
    expect(returnableQty(rl({ billedQty: 10 }))).toBe(0);
  });
});

describe('returnState', () => {
  const l = (qty: number, returnedQty: number) => ({ id: 'l', qty, returnedQty }) as never;
  const d = (...lines: never[]) =>
    ({ id: 'd', code: 'X', status: 'SUBMITTED', items: lines }) as never;
  it('says none, partly or returned', () => {
    expect(returnState(d(l(10, 0)))).toBe('none');
    expect(returnState(d(l(10, 4)))).toBe('partly');
    expect(returnState(d(l(10, 10), l(5, 2)))).toBe('partly');
    expect(returnState(d(l(10, 10), l(5, 5)))).toBe('returned');
  });
});

describe('billingState with returns', () => {
  const doc = (billed: number, returned: number) =>
    ({
      id: 'd',
      code: 'X',
      status: 'SUBMITTED',
      items: [{ id: 'l', qty: 500, billedQty: billed, returnedQty: returned }],
    }) as never;
  it('is billed when everything that was kept is billed', () => {
    expect(billingState(doc(400, 100), true)).toBe('billed');
    expect(billingState(doc(300, 100), true)).toBe('partly');
    expect(billingState(doc(0, 100), true)).toBe('none');
  });
});
