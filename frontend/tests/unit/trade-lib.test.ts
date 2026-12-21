import { describe, expect, it } from 'vitest';
import { KINDS } from '@/features/trade/config';
import { blankLine, checkLines } from '@/features/trade/forms/LinesEditor';
import { isLive, pendingQty, qtyRound } from '@/features/trade/lib';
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
