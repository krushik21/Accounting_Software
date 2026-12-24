import { describe, expect, it } from 'vitest';
import { splitAdvances } from '@/features/trade/advance';

describe('splitAdvances', () => {
  it('uses advances on the bills in order and leaves the rest for money', () => {
    const r = splitAdvances(
      [
        { id: 'A', settle: 300 },
        { id: 'B', settle: 500 },
      ],
      [{ id: 'ADV', use: 400 }],
    );
    expect(r.uses).toEqual([
      { advanceId: 'ADV', billId: 'A', amount: 300 },
      { advanceId: 'ADV', billId: 'B', amount: 100 },
    ]);
    expect([...r.left.values()]).toEqual([0, 400]);
    expect(r.unplaced).toBe(0);
  });

  it('says how much advance has no bill to go to', () => {
    expect(splitAdvances([{ id: 'A', settle: 100 }], [{ id: 'ADV', use: 150 }]).unplaced).toBe(50);
  });
});
