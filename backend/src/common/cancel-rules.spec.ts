import { describe, expect, it } from 'vitest';
import { booksLockProblem, isSameDay, istDay, tdsDepositWindowPassed } from './cancel-rules.js';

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
    expect(tdsDepositWindowPassed(new Date('2026-03-20T00:00:00Z'), new Date('2026-04-07T00:00:00Z'))).toBe(false);
    expect(tdsDepositWindowPassed(new Date('2026-03-20T00:00:00Z'), new Date('2026-04-08T00:00:00Z'))).toBe(true);
  });
});
