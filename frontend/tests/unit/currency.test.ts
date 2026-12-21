import { describe, expect, it } from 'vitest';
import { formatINR } from '@/lib/currency';

describe('formatINR', () => {
  it('formats numbers with Indian lakhs/crores grouping', () => {
    expect(formatINR(125400)).toBe('₹1,25,400.00');
    expect(formatINR(10000000)).toBe('₹1,00,00,000.00');
  });

  it('supports compact mode without decimals', () => {
    expect(formatINR(245800, { compact: true })).toBe('₹2,45,800');
  });

  it('returns ₹0.00 for null, undefined, or invalid input', () => {
    expect(formatINR(null)).toBe('₹0.00');
    expect(formatINR(undefined)).toBe('₹0.00');
    expect(formatINR('not-a-number')).toBe('₹0.00');
  });
});
