import { describe, expect, it } from 'vitest';
import { contractProblems } from './support/contract.js';

describe('the contract check itself', () => {
  const line = { account: 'Cash', debit: 5, credit: 0 };

  it('accepts a real endpoint and finds what is wrong with a call', () => {
    expect(contractProblems('GET', '/masters/lists/defaults')).toEqual([]);
    expect(contractProblems('GET', '/nothing')[0]).toContain('not an endpoint');
    expect(contractProblems('GET', '/reports/accounting/gstr-1?fromDate=2026-04-01')[0]).toContain('toDate is missing');
    const problems = contractProblems('PUT', '/journal-entries/1', { lines: [line, { ...line, debit: '5' }], colour: 'red' });
    expect(problems.join(' ')).toContain('colour is not in the contract');
    expect(problems.join(' ')).toContain('lines[1].debit must be a number');
    expect(problems.join(' ')).toContain('is missing');
  });
});
