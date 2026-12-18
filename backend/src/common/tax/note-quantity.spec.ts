import { describe, expect, it } from 'vitest';
import { noteQtyProblem } from './note-quantity.js';

const base = { requested: 40, invoiced: 100, alreadyNoted: 0, noun: 'Debit note' };

describe('noteQtyProblem', () => {
  it('allows a part or the whole invoiced qty', () => {
    expect(noteQtyProblem(base)).toBeNull();
    expect(noteQtyProblem({ ...base, requested: 100 })).toBeNull();
  });
  it('rejects more than invoiced', () => {
    expect(noteQtyProblem({ ...base, requested: 100.001 })).toMatch(/only 100 is left/);
  });
  it('counts earlier notes: three notes of 100 on an invoice of 100 are not allowed', () => {
    expect(noteQtyProblem({ ...base, requested: 100, alreadyNoted: 100 })).toMatch(/only 0 is left/);
    expect(noteQtyProblem({ ...base, requested: 50, alreadyNoted: 60 })).toMatch(/only 40 is left/);
    expect(noteQtyProblem({ ...base, requested: 40, alreadyNoted: 60 })).toBeNull();
  });
  it('names the document type', () => {
    expect(noteQtyProblem({ ...base, noun: 'Credit note', requested: 101 })).toMatch(/^Credit note qty/);
  });
});
