/**
 * Lockout after repeated wrong passwords (REQ-AUTH-008).
 * Owner decision 2026-12-21: password reset is not needed; the lockout numbers below are the
 * recommended default (5 wrong tries, 15 minutes) and live in one place so they are easy to change.
 */
export const MAX_WRONG_PASSWORDS = 5;
export const LOCK_MINUTES = 15;

/** What to store after one more wrong password. */
export function afterWrongPassword(
  failedSoFar: number,
  now: Date,
): { failedLoginCount: number; lockedUntil: Date | null } {
  const count = failedSoFar + 1;
  if (count >= MAX_WRONG_PASSWORDS) {
    return { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) };
  }
  return { failedLoginCount: count, lockedUntil: null };
}

/** Whole minutes (rounded up) still to wait, or 0 when the account is not locked. */
export function lockMinutesLeft(lockedUntil: Date | null, now: Date): number {
  if (!lockedUntil || lockedUntil <= now) return 0;
  return Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000);
}
