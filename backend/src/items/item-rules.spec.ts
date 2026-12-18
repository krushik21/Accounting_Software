import { describe, it, expect } from 'vitest';
import {
  combinations,
  findOverlap,
  gstRateProblem,
  numericAbbreviation,
  numericValues,
  rateFor,
  ratesOn,
  todayIso,
  variantCode,
  variantName,
  type RateRow,
} from './item-rules.js';

const row = (validFrom: string, min: number, max: number | null, rate: number): RateRow => ({
  validFrom,
  minNetRate: min,
  maxNetRate: max,
  gstRate: rate,
  gstTreatment: 'TAXABLE',
});

describe('item rules', () => {
  it('REQ-ITM-006: price bands of one date may not overlap (both ends included)', () => {
    const low = row('2025-09-22', 0, 2500, 5);
    expect(findOverlap([low], row('2025-09-22', 2500.01, null, 18))).toBeNull();
    expect(findOverlap([low], row('2025-09-22', 2500, null, 18))).toBe(low);
    expect(findOverlap([low], row('2025-09-22', 0, null, 18))).toBe(low);
    expect(findOverlap([low], row('2026-04-01', 0, null, 18))).toBeNull();
  });

  it('REQ-ITM-006: rows of the newest date on or before the bill date apply', () => {
    const rows = [
      row('2017-07-01', 0, 1000, 5),
      row('2017-07-01', 1000.01, null, 12),
      row('2025-09-22', 0, 2500, 5),
      row('2025-09-22', 2500.01, null, 18),
    ];
    expect(ratesOn(rows, '2025-01-01').map((r) => r.gstRate)).toEqual([5, 12]);
    expect(ratesOn(rows, '2025-09-22').map((r) => r.gstRate)).toEqual([5, 18]);
    expect(ratesOn(rows, '2017-01-01')).toEqual([]);
  });

  it('REQ-ITM-006: garment rule picks the rate by net price and date', () => {
    const rows = [row('2025-09-22', 0, 2500, 5), row('2025-09-22', 2500.01, null, 18)];
    expect(rateFor(rows, '2026-12-15', 1999)?.gstRate).toBe(5);
    expect(rateFor(rows, '2026-12-15', 2500)?.gstRate).toBe(5);
    expect(rateFor(rows, '2026-12-15', 3200)?.gstRate).toBe(18);
    expect(rateFor(rows, '2025-01-01', 1999)).toBeNull();
    // A later row for one band only leaves the other band on its older row.
    const later = [...rows, row('2027-04-01', 0, 2500, 12)];
    expect(rateFor(later, '2027-05-01', 1000)?.gstRate).toBe(12);
    expect(rateFor(later, '2027-05-01', 3000)?.gstRate).toBe(18);
    expect(ratesOn(later, '2027-05-01').map((r) => r.gstRate)).toEqual([12, 18]);
  });

  it('REQ-ITM-004: combinations, codes and names of variants', () => {
    expect(
      combinations([
        ['RED', 'BLU'],
        ['S', 'M'],
      ]),
    ).toEqual([
      ['RED', 'S'],
      ['RED', 'M'],
      ['BLU', 'S'],
      ['BLU', 'M'],
    ]);
    expect(variantCode('SHIRT-CTN', ['RED', 'M'])).toBe('SHIRT-CTN-RED-M');
    expect(variantName('Cotton Shirt', ['Red', 'M'])).toBe('Cotton Shirt - Red - M');
  });

  it('REQ-ITM-003: numeric option values and their short forms', () => {
    expect(numericValues(44, 50, 2)).toEqual(['44', '46', '48', '50']);
    expect(numericValues(1, 2, 0.5)).toEqual(['1', '1.5', '2']);
    expect(numericAbbreviation('1.5')).toBe('1P5');
  });

  it('today is the Indian date', () => {
    expect(todayIso(new Date('2026-12-15T20:00:00Z'))).toBe('2026-12-16');
  });
});

describe('GST 2.0 rate rules', () => {
  it('rejects the withdrawn 12% and 28% slabs from 22-Sep-2025', () => {
    expect(gstRateProblem(12, '2025-09-22')).toMatch(/withdrawn/);
    expect(gstRateProblem(28, '2026-01-01')).toMatch(/withdrawn/);
  });
  it('still allows 12% and 28% for earlier bill dates (old invoices)', () => {
    expect(gstRateProblem(12, '2025-09-21')).toBeNull();
    expect(gstRateProblem(28, '2024-04-01')).toBeNull();
  });
  it('allows 40% only from the cutoff, and 5/18/3/0.25/0 always', () => {
    expect(gstRateProblem(40, '2025-09-21')).toMatch(/only from/);
    expect(gstRateProblem(40, '2025-09-22')).toBeNull();
    for (const r of [0, 0.25, 3, 5, 18]) expect(gstRateProblem(r, '2025-04-01')).toBeNull();
  });
});
