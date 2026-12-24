import { describe, expect, it } from 'vitest';
import { editableLines } from '@/features/journals/JournalForm';
import { emptyLine, requestBody, requestId, syncing, totals } from '@/features/journals/journals-api';

describe('journal form', () => {
  it('adds money without rounding errors', () => {
    const lines = [
      { debit: '0.1', credit: '' },
      { debit: '0.2', credit: '' },
      { debit: '', credit: '0.3' },
    ];
    expect(totals(lines)).toEqual({ debit: 0.3, credit: 0.3, difference: 0 });
  });

  it('sends numbers and leaves out lines that were not filled', () => {
    const body = requestBody({
      postingDate: '2026-12-24',
      kind: 'JOURNAL',
      narration: ' Salary ',
      referenceNo: '',
      referenceDate: '',
      lines: [
        { account: 'Salary', debit: '10', credit: '', note: '' },
        { account: 'Cash', debit: '', credit: '10', note: '' },
        emptyLine(),
      ],
    });
    expect(body).toEqual({
      postingDate: '2026-12-24',
      kind: 'JOURNAL',
      narration: 'Salary',
      lines: [
        { account: 'Salary', debit: 10, credit: 0 },
        { account: 'Cash', debit: 0, credit: 10 },
      ],
    });
  });

  it('keeps reloading only while a posted entry is on its way', () => {
    expect(syncing([{ status: 'DRAFT', syncStatus: 'PENDING' }])).toBe(false);
    expect(syncing([{ status: 'SUBMITTED', syncStatus: 'PENDING' }])).toBe(true);
  });

  it('makes a version 4 id', () => {
    expect(requestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('hides the Temporary Opening side of an opening draft and keeps two lines to type in', () => {
    const loan = { account: 'Loan', debit: '', credit: '500', note: '' };
    const other = { account: 'Temporary', debit: '500', credit: '', note: '' };
    expect(editableLines([loan, other], new Set(['Temporary']))).toEqual([loan, emptyLine()]);
  });
});
