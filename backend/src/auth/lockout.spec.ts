import { describe, expect, it } from 'vitest';
import {
  afterWrongPassword,
  LOCK_MINUTES,
  lockMinutesLeft,
  MAX_WRONG_PASSWORDS,
} from './lockout.js';

const now = new Date('2026-12-21T10:00:00Z');

describe('lockout', () => {
  it('counts wrong passwords and locks on the last allowed try', () => {
    expect(afterWrongPassword(0, now)).toEqual({ failedLoginCount: 1, lockedUntil: null });
    const locked = afterWrongPassword(MAX_WRONG_PASSWORDS - 1, now);
    expect(locked.failedLoginCount).toBe(0);
    expect(locked.lockedUntil?.toISOString()).toBe(
      new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString(),
    );
  });
  it('tells how long is left, rounded up, and 0 once the lock has passed', () => {
    expect(lockMinutesLeft(new Date('2026-12-21T10:00:30Z'), now)).toBe(1);
    expect(lockMinutesLeft(new Date('2026-12-21T10:15:00Z'), now)).toBe(15);
    expect(lockMinutesLeft(new Date('2026-12-21T09:59:00Z'), now)).toBe(0);
    expect(lockMinutesLeft(null, now)).toBe(0);
  });
});
