import { describe, expect, it } from 'vitest';
import { bookBalance, closingStockEntry } from '@/features/journals/closing-stock';

const entry = (counted: number, book: number) =>
  closingStockEntry({ date: '2026-12-24', counted, book, stockAccount: 'Stock', costAccount: 'Cost' });

describe('closing stock', () => {
  it('reads what the books hold from the trial balance', () => {
    const rows = [{ account: 'Stock', closing_debit: 18000, closing_credit: 0 }];
    expect(bookBalance(rows, 'Stock')).toBe(18000);
    // an account with nothing in it is left out of the report
    expect(bookBalance(rows, 'Other')).toBe(0);
  });

  it('turns goods that are gone into a cost', () => {
    expect(entry(12000, 18000)!.lines).toMatchObject([
      { account: 'Stock', debit: '', credit: '6000.00' },
      { account: 'Cost', debit: '6000.00', credit: '' },
    ]);
  });

  it('adds to stock when more is left than the books say, and does nothing when equal', () => {
    expect(entry(20000.1, 18000)!.lines[0]).toMatchObject({ account: 'Stock', debit: '2000.10' });
    expect(entry(18000, 18000)).toBeNull();
  });
});
