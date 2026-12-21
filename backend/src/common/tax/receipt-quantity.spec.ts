import { describe, expect, it } from 'vitest';
import { receiptQtyProblem } from './receipt-quantity.js';

const base = { requested: 40, ordered: 100, alreadyTaken: 0, tolerancePercent: 0 };

describe('receiptQtyProblem', () => {
  it('allows a partial and a full receipt', () => {
    expect(receiptQtyProblem(base)).toBeNull();
    expect(receiptQtyProblem({ ...base, requested: 100 })).toBeNull();
  });
  it('rejects more than ordered', () => {
    expect(receiptQtyProblem({ ...base, requested: 100.5 })).toMatch(/only 100 is still pending/);
  });
  it('counts earlier and draft receipts', () => {
    expect(receiptQtyProblem({ ...base, requested: 50, alreadyTaken: 60 })).toMatch(/only 40 is still pending/);
    expect(receiptQtyProblem({ ...base, requested: 40, alreadyTaken: 60 })).toBeNull();
  });
  it('can say Delivering for the sales side', () => {
    expect(receiptQtyProblem({ ...base, requested: 101, verb: 'Delivering' })).toMatch(/^Delivering 101/);
  });
  it('applies the tolerance', () => {
    expect(receiptQtyProblem({ ...base, requested: 103, tolerancePercent: 3 })).toBeNull();
    expect(receiptQtyProblem({ ...base, requested: 104, tolerancePercent: 3 })).toMatch(/3% tolerance/);
  });
});
