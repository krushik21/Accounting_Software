/**
 * Pure item rules (REQ-ITM-003, 004, 006), kept free of the database so they are easy to test.
 */

/** A GST rate row of an HSN code (REQ-ITM-006). Amounts as numbers; null max = no upper limit. */
export interface RateRow {
  validFrom: string; // YYYY-MM-DD
  minNetRate: number;
  maxNetRate: number | null;
  gstRate: number;
  gstTreatment: string;
}

/**
 * Rows of one HSN on the same date must not overlap in price band (the ERPNext Item Tax Template
 * docs warn that overlaps make the chosen rate unpredictable). Bands include both ends.
 * Returns the row that clashes with `next`, or null.
 */
export function findOverlap(existing: RateRow[], next: RateRow): RateRow | null {
  const hi = (r: RateRow) => r.maxNetRate ?? Number.POSITIVE_INFINITY;
  return (
    existing.find(
      (r) => r.validFrom === next.validFrom && r.minNetRate <= hi(next) && next.minNetRate <= hi(r),
    ) ?? null
  );
}

/**
 * The rows that apply on a date, the way ERPNext picks an item tax row: newest validFrom first, and
 * a row is used for the net rates its band covers. An older row is shown only where no newer row
 * (on or before the date) overlaps its band.
 */
export function ratesOn(rows: RateRow[], date: string): RateRow[] {
  const valid = rows
    .filter((r) => r.validFrom <= date)
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom) || a.minNetRate - b.minNetRate);
  const kept: RateRow[] = [];
  for (const r of valid)
    if (
      !findOverlap(
        kept.map((k) => ({ ...k, validFrom: r.validFrom })),
        r,
      )
    )
      kept.push(r);
  return kept.sort((a, b) => a.minNetRate - b.minNetRate);
}

/** The row ERPNext uses for a bill date and net rate per stock unit, or null. */
export function rateFor(rows: RateRow[], date: string, netRate: number): RateRow | null {
  return (
    rows
      .filter((r) => r.validFrom <= date)
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
      .find((r) => r.minNetRate <= netRate && (r.maxNetRate === null || netRate <= r.maxNetRate)) ??
    null
  );
}

/** Every combination of the given value lists, in order (cartesian product). */
export function combinations<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((c) => list.map((v) => [...c, v])), [[]]);
}

/** Numeric option values from, to, step (inclusive). Up to 1000 values. */
export function numericValues(from: number, to: number, step: number): string[] {
  const out: string[] = [];
  const decimals = Math.max(dec(from), dec(step));
  for (let i = 0; i <= 1000; i++) {
    const v = from + i * step;
    if (v > to + 1e-9) break;
    out.push(trimNumber(v.toFixed(decimals)));
  }
  return out;
}

/** Short form of a numeric value for a code: 58 → "58", 1.5 → "1P5". */
export function numericAbbreviation(value: string): string {
  return value.replace('.', 'P');
}

/** Variant code = main code + value short forms (ERPNext Item Variants naming). */
export function variantCode(mainCode: string, abbreviations: string[]): string {
  return [mainCode, ...abbreviations].join('-');
}

/** Variant name = main name + values. */
export function variantName(mainName: string, values: string[]): string {
  return [mainName, ...values].join(' - ');
}

export function todayIso(now = new Date()): string {
  // Bills follow Indian dates.
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function dec(n: number): number {
  const s = String(n);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

function trimNumber(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

/** GST 2.0 (56th GST Council, effective 22-Sep-2025) replaced the 12% and 28% slabs. */
export const GST_RATE_CUTOFF = '2025-09-22';
/** Rates valid for any bill date: nil, special rates (0.25% rough diamonds, 3% gold/silver), 5%, 18%. */
export const COMMON_GST_RATES = [0, 0.25, 3, 5, 18] as const;
/** Rates that exist only for bill dates before the cutoff. */
export const LEGACY_GST_RATES = [12, 28] as const;
/** Rates that exist only from the cutoff (new 40% slab for sin and luxury goods). */
export const NEW_GST_RATES = [40] as const;
export const ALL_GST_RATES = [0, 0.25, 3, 5, 12, 18, 28, 40] as const;

/** A problem with using `rate` for bills dated `validFrom` (YYYY-MM-DD), or null. */
export function gstRateProblem(rate: number, validFrom: string): string | null {
  if ((LEGACY_GST_RATES as readonly number[]).includes(rate) && validFrom >= GST_RATE_CUTOFF)
    return `${rate}% was withdrawn from ${GST_RATE_CUTOFF} (GST 2.0); use 5%, 18% or 40% for dates on or after it`;
  if ((NEW_GST_RATES as readonly number[]).includes(rate) && validFrom < GST_RATE_CUTOFF)
    return `${rate}% applies only from ${GST_RATE_CUTOFF}`;
  return null;
}
