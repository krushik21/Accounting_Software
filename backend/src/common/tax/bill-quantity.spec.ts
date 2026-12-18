import { describe, expect, it } from 'vitest';
import { billQtyProblem } from './bill-quantity.js';

const base = { requested: 10, available: 100, alreadyBilled: 0, tolerancePercent: 0, basis: 'received' as const };

describe('billQtyProblem', () => {
  it('allows billing up to the received qty', () => {
    expect(billQtyProblem(base)).toBeNull();
    expect(billQtyProblem({ ...base, requested: 100 })).toBeNull();
  });
  it('rejects billing more than received', () => {
    expect(billQtyProblem({ ...base, requested: 100.001 })).toMatch(/more than the received qty 100/);
  });
  it('counts what is already billed', () => {
    expect(billQtyProblem({ ...base, requested: 30, alreadyBilled: 80 })).toMatch(/only 20 is left/);
    expect(billQtyProblem({ ...base, requested: 20, alreadyBilled: 80 })).toBeNull();
  });
  it('applies the tolerance percent', () => {
    expect(billQtyProblem({ ...base, requested: 102, tolerancePercent: 2 })).toBeNull();
    expect(billQtyProblem({ ...base, requested: 102.5, tolerancePercent: 2 })).toMatch(/2% tolerance/);
  });
  it('says ordered when the basis is the PO', () => {
    expect(billQtyProblem({ ...base, requested: 101, basis: 'ordered' })).toMatch(/ordered qty/);
  });
});
