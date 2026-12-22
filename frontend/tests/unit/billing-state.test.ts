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
