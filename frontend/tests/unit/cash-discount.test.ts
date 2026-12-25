import { describe, expect, it } from 'vitest';
import { cashDiscount } from '@/features/trade/lib';

describe('cashDiscount', () => {
  const terms = { discountPercent: '2', discountDays: 10 };

  it('offers the percent of the bill total while the days last', () => {
    expect(cashDiscount(100000, '2026-12-01', '2026-12-11', terms)).toEqual({ percent: 2, paise: 200000 });
    expect(cashDiscount(999.99, '2026-12-01', '2026-12-01', terms)).toEqual({ percent: 2, paise: 2000 });
  });

  it('offers nothing once the days have passed, before the bill date, or without terms', () => {
    expect(cashDiscount(100000, '2026-12-01', '2026-12-12', terms)).toBeNull();
    expect(cashDiscount(100000, '2026-12-05', '2026-12-04', terms)).toBeNull();
    expect(cashDiscount(100000, '2026-12-01', '2026-12-02', null)).toBeNull();
    expect(cashDiscount(100000, '2026-12-01', '2026-12-02', { discountPercent: null, discountDays: null })).toBeNull();
  });
});
