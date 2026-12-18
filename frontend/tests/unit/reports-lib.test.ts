import { describe, expect, it } from 'vitest';
import { toCsv } from '@/features/reports/csv';
import { financialYear, presetRange } from '@/features/reports/dates';

describe('report dates', () => {
  it('finds the Indian financial year (1 Apr - 31 Mar) for any day', () => {
    expect(financialYear(new Date(2026, 11, 18))).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(financialYear(new Date(2027, 1, 10))).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(financialYear(new Date(2026, 3, 1)).from).toBe('2026-04-01');
    expect(financialYear(new Date(2026, 2, 31)).from).toBe('2025-04-01');
  });

  it('builds month and quarter presets', () => {
    const today = new Date(2026, 11, 18);
    expect(presetRange('This month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('Last month', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('This quarter', today)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(presetRange('This quarter', new Date(2027, 0, 5))).toEqual({
      from: '2027-01-01',
      to: '2027-03-31',
    });
    expect(presetRange('Last month', new Date(2027, 0, 5))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
});

describe('toCsv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(
      toCsv(
        ['A', 'B'],
        [
          ['x, y', 'say "hi"'],
          [1, null],
        ],
      ),
    ).toBe('A,B\n"x, y","say ""hi"""\n1,');
  });
});
