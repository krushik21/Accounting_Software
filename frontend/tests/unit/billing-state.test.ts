import { describe, expect, it } from 'vitest';
import { billingState } from '@/features/trade/lib';
import type { TradeDoc } from '@/features/trade/types';

const doc = (lines: [number, number][]) =>
  ({
    id: 'x',
    code: 'PO-1',
    status: 'SUBMITTED',
    items: lines.map(([qty, billedQty], i) => ({ id: `l${i}`, qty, billedQty })),
  }) as unknown as TradeDoc;

describe('billingState', () => {
  it('says none, partly or billed from the billed quantities', () => {
    expect(billingState(doc([[10, 0]]))).toBe('none');
    expect(billingState(doc([[10, 4]]))).toBe('partly');
    expect(
      billingState(
        doc([
          [10, 10],
          [5, 2],
        ]),
      ),
    ).toBe('partly');
    expect(
      billingState(
        doc([
          [10, 10],
          [5, 5],
        ]),
      ),
    ).toBe('billed');
    expect(billingState({ ...doc([]), items: [] })).toBe('none');
  });
});

import { billableQty, hasUnbilled } from '@/features/trade/lib';
import type { DocLine } from '@/features/trade/types';

describe('billableQty', () => {
  const line = (qty: number, billedQty: number, returnedQty: number) =>
    ({ qty, billedQty, returnedQty }) as unknown as DocLine;

  it('takes off returned goods only when asked (sales)', () => {
    expect(billableQty(line(100, 0, 20), true)).toBe(80);
    expect(billableQty(line(100, 0, 20), false)).toBe(100);
    // invoiced 60, then 20 returned: only 20 more can be invoiced
    expect(billableQty(line(100, 60, 20), true)).toBe(20);
    // return bigger than the unbilled part: nothing more
    expect(billableQty(line(100, 60, 50), true)).toBe(0);
  });

  it('a fully returned delivery has nothing left to invoice', () => {
    const d = { items: [line(10, 0, 10)] } as unknown as TradeDoc;
    expect(hasUnbilled(d, true)).toBe(false);
    expect(hasUnbilled(d, false)).toBe(true);
  });
});
