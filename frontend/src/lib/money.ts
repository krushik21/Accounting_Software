/**
 * Money in this app is rupees with at most 2 decimals. Floating-point arithmetic on rupees drifts
 * (0.1 + 0.2 !== 0.3), so every sum, product or comparison goes through whole paise (integers).
 * Amounts are shown with `formatINR` (lib/currency) and sent to the API as plain numbers.
 */

const MONEY_TEXT = /^\d{1,11}(\.\d{1,2})?$/;

/** True when `text` is a non-negative amount with at most 2 decimals ("" is not an amount). */
export function isMoneyText(text: string): boolean {
  return MONEY_TEXT.test(text.trim());
}

/** Whole paise from an amount typed as text ("1,250.5" → 125050). Null when it is not a valid amount. */
export function paiseFromText(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (!MONEY_TEXT.test(t)) return null;
  const [rupees, fraction = ''] = t.split('.');
  return Number(rupees) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Whole paise from a number or numeric string coming from the API (rounded half away from zero). */
export function toPaise(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return 0;
  // 1.005 * 100 = 100.49999999999999, so round on a slightly nudged value.
  return Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9);
}

export function fromPaise(paise: number): number {
  return paise / 100;
}

/** Amount typed as text → rupees as a number, or null when blank or invalid. */
export function parseMoney(text: string): number | null {
  const paise = paiseFromText(text);
  return paise === null ? null : fromPaise(paise);
}

/** Exact sum of amounts. */
export function sumMoney(...values: (number | string | null | undefined)[]): number {
  return fromPaise(values.reduce<number>((total, v) => total + toPaise(v), 0));
}

/** amount × percent / 100, rounded to the nearest paisa (half up), e.g. GST on a line. */
export function percentOf(amount: number | string, percent: number): number {
  return fromPaise(Math.round((toPaise(amount) * percent) / 100 + 1e-9));
}

/** -1, 0 or 1 comparing two amounts exactly. */
export function compareMoney(a: number | string, b: number | string): -1 | 0 | 1 {
  const d = toPaise(a) - toPaise(b);
  return d === 0 ? 0 : d < 0 ? -1 : 1;
}

/** Plain "1250.50" for an input box (no currency symbol, no grouping). */
export function moneyToInput(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  return toPaise(value) % 100 === 0
    ? String(toPaise(value) / 100)
    : (toPaise(value) / 100).toFixed(2);
}
