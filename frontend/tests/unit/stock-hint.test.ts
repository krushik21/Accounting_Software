import { describe, expect, it } from 'vitest';
import {
  blankLine,
  checkLines,
  stockNote,
  type StockHint,
} from '@/features/trade/forms/LinesEditor';
import { stockOf } from '@/features/trade/lookups';

const rows = [
  { itemId: 'i1', warehouseId: 'w1', uomId: 'u1', lotNumber: null, qty: 50 },
  { itemId: 'i1', warehouseId: 'w2', uomId: 'u1', lotNumber: null, qty: 20 },
  { itemId: 'i1', warehouseId: 'w1', uomId: 'u2', lotNumber: null, qty: 9 },
];
const line = (qty: string) => ({ ...blankLine(), itemId: 'i1', uomId: 'u1', qty, rate: '10' });

describe('stock shown on order and delivery lines', () => {
  it('adds warehouses for an order, one warehouse for a delivery, and keeps units apart', () => {
    expect(stockOf(rows, 'i1', 'u1')).toBe(70);
    expect(stockOf(rows, 'i1', 'u1', 'w1')).toBe(50);
    expect(stockOf(rows, 'i1', 'u2', 'w1')).toBe(9);
  });

  it('an order only warns, a delivery is an error', () => {
    const base = { available: () => 50, where: 'Main warehouse' };
    const order: StockHint = { ...base, strict: false };
    const delivery: StockHint = { ...base, strict: true };
    expect(stockNote(order, line('60'), 'Meter')?.tone).toBe('warn');
    expect(stockNote(delivery, line('60'), 'Meter')).toEqual({
      text: 'Only 50 Meter in stock in Main warehouse',
      tone: 'error',
    });
    expect(stockNote(delivery, line('10'), 'Meter')?.tone).toBe('ok');
    expect(stockNote({ ...delivery, available: () => null }, line('10'), 'Meter')).toBeNull();
  });

  it('a delivery line above the stock fails the form check; equal is fine', () => {
    const maxStock = () => ({ have: 50, where: 'Main warehouse' });
    const bad = checkLines([line('51')], { needRate: true, maxStock });
    expect(bad.ok).toBe(false);
    expect(bad.lines[0]!.error).toBe(
      'Only 50 in stock in Main warehouse. Lower the quantity to 50 or less.',
    );
    const none = checkLines([line('5')], {
      needRate: true,
      maxStock: () => ({ have: 0, where: 'Main warehouse' }),
    });
    expect(none.lines[0]!.error).toMatch(/^None in stock in Main warehouse/);
    expect(checkLines([line('50')], { needRate: true, maxStock }).ok).toBe(true);
  });
});
