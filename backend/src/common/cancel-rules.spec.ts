import { describe, expect, it } from 'vitest';
import {
  ageBucket,
  tdsDepositDueDate,
  booksLockProblem,
  directInvoiceCancelProblem,
  isSameDay,
  istDay,
  tdsDepositWindowPassed,
} from './cancel-rules.js';

describe('booksLockProblem', () => {
  const lock = new Date('2026-11-30');
  it('allows documents after the lock date and everything when there is no lock', () => {
    expect(booksLockProblem(lock, '2026-12-01', 'Invoice')).toBeNull();
    expect(booksLockProblem(null, '2020-01-01', 'Invoice')).toBeNull();
  });
  it('refuses documents on or before the lock date', () => {
    expect(booksLockProblem(lock, '2026-11-30', 'Invoice')).toMatch(/locked until 2026-11-30/);
    expect(booksLockProblem(lock, new Date('2026-10-01'), 'Invoice')).toMatch(/dated 2026-10-01/);
  });
});

describe('isSameDay (India time)', () => {
  it('compares calendar days in IST, not UTC', () => {
    // 20:00 UTC on the 17th is 01:30 IST on the 18th.
    const created = new Date('2026-12-17T20:00:00Z');
    expect(istDay(created)).toBe('2026-12-18');
    expect(isSameDay(created, new Date('2026-12-18T10:00:00Z'))).toBe(true);
    expect(isSameDay(created, new Date('2026-12-19T10:00:00Z'))).toBe(false);
  });
});

describe('tdsDepositWindowPassed', () => {
  const deducted = new Date('2026-12-10T00:00:00Z');
  it('is open until the 7th of the next month', () => {
    expect(tdsDepositWindowPassed(deducted, new Date('2026-12-31T10:00:00Z'))).toBe(false);
    expect(tdsDepositWindowPassed(deducted, new Date('2027-01-07T10:00:00Z'))).toBe(false);
  });
  it('is closed from the 8th', () => {
    expect(tdsDepositWindowPassed(deducted, new Date('2027-01-08T10:00:00Z'))).toBe(true);
  });
  it('rolls over the year end', () => {
    expect(
      tdsDepositWindowPassed(new Date('2026-12-20T00:00:00Z'), new Date('2027-01-07T00:00:00Z')),
    ).toBe(false);
    expect(
      tdsDepositWindowPassed(new Date('2026-12-20T00:00:00Z'), new Date('2027-01-08T00:00:00Z')),
    ).toBe(true);
  });
});

describe('directInvoiceCancelProblem', () => {
  const now = new Date('2026-12-18T10:00:00Z');
  const base = {
    createdAt: new Date('2026-12-18T05:00:00Z'),
    now,
    hasPayment: false,
    hasNotes: false,
    noteName: 'debit note',
  };
  it('allows a clean invoice made today', () => {
    expect(directInvoiceCancelProblem(base)).toBeNull();
  });
  it('refuses when paid, when a note exists, or on a later day', () => {
    expect(directInvoiceCancelProblem({ ...base, hasPayment: true })).toMatch(/payment/);
    expect(directInvoiceCancelProblem({ ...base, hasNotes: true })).toMatch(/debit note exists/);
    expect(
      directInvoiceCancelProblem({ ...base, createdAt: new Date('2026-12-17T05:00:00Z') }),
    ).toMatch(/after the day/);
  });
});

describe('tdsDepositDueDate', () => {
  it('is the 7th of the next month, and 30 April for March', () => {
    expect(tdsDepositDueDate(new Date('2026-12-20T00:00:00Z'))).toBe('2027-01-07');
    expect(tdsDepositDueDate(new Date('2026-03-20T00:00:00Z'))).toBe('2026-04-30');
  });
  it('a March deduction is still open on 7 April', () => {
    expect(
      tdsDepositWindowPassed(new Date('2026-03-20T00:00:00Z'), new Date('2026-04-20T00:00:00Z')),
    ).toBe(false);
    expect(
      tdsDepositWindowPassed(new Date('2026-03-20T00:00:00Z'), new Date('2026-05-01T00:00:00Z')),
    ).toBe(true);
  });
});

describe('ageBucket', () => {
  const asOn = new Date('2026-12-31T00:00:00Z');
  it.each([
    ['2026-12-31', 'current'],
    ['2026-12-01', 'current'], // 30 days
    ['2026-11-30', 'days31to60'], // 31 days
    ['2026-11-01', 'days31to60'], // 60 days
    ['2026-10-31', 'days61to90'], // 61 days
    ['2026-10-02', 'days61to90'], // 90 days
    ['2026-10-01', 'over90'], // 91 days
  ])('%s is %s', (date, bucket) => {
    expect(ageBucket(new Date(`${date}T00:00:00Z`), asOn)).toBe(bucket);
  });
});
