/**
 * Pure rules for the cancel and correction rule (see docs/ACCOUNTING_INFO/08-documents-and-books.md).
 */

const IST_OFFSET_MS = 5.5 * 3_600_000;

/** Calendar day (India time) of an instant, as yyyy-mm-dd. */
export function istDay(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Books lock: nothing dated on or before the lock date may be added or cancelled. */
export function booksLockProblem(
  lockedUntil: Date | null | undefined,
  docDate: Date | string,
  what: string,
): string | null {
  if (!lockedUntil) return null;
  const doc = typeof docDate === 'string' ? docDate.slice(0, 10) : docDate.toISOString().slice(0, 10);
  const lock = lockedUntil.toISOString().slice(0, 10);
  if (doc > lock) return null;
  return `${what} is dated ${doc}, but the books are locked until ${lock}; nothing dated on or before that day can be added or cancelled`;
}

/** An invoice may be cancelled directly only on the day it was created (India time). */
export function isSameDay(createdAt: Date, now: Date): boolean {
  return istDay(createdAt) === istDay(now);
}

/**
 * TDS deducted in a month must be deposited by the 7th of the next month (30 April for March).
 * After that date the money is with the government, so cancelling the payment needs a CA.
 */
export function tdsDepositWindowPassed(deductedOn: Date, now: Date): boolean {
  const d = new Date(deductedOn.getTime() + IST_OFFSET_MS);
  const deadline = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 7);
  const today = new Date(now.getTime() + IST_OFFSET_MS);
  const todayUtcMidnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return todayUtcMidnight > deadline;
}

/**
 * A submitted invoice is never edited. It may be cancelled directly only on the day it was made,
 * before anything depends on it; after that the correction is a debit/credit note plus a new invoice.
 */
export function directInvoiceCancelProblem(a: {
  createdAt: Date;
  now: Date;
  hasPayment: boolean;
  hasNotes: boolean;
  noteName: string;
}): string | null {
  if (a.hasPayment) return 'Cannot cancel: a payment is already recorded against it. Cancel the payment first';
  if (a.hasNotes) return `Cannot cancel: a ${a.noteName} exists against it. Cancel the note first`;
  if (!isSameDay(a.createdAt, a.now)) {
    return `Cannot cancel an invoice after the day it was made. Correct it with a ${a.noteName} and, if needed, a new invoice`;
  }
  return null;
}
