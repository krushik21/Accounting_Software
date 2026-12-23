const p = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;

export interface Range {
  from: string;
  to: string;
}

/** Indian financial year (1 Apr - 31 Mar) that contains `today`. */
export function financialYear(today = new Date()): Range {
  const y = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return { from: `${y}-04-01`, to: `${y + 1}-03-31` };
}

export const PRESETS = ['This month', 'Last month', 'This quarter', 'This financial year'] as const;
export type Preset = (typeof PRESETS)[number];

export function presetRange(preset: Preset, today = new Date()): Range {
  const y = today.getFullYear();
  const m = today.getMonth();
  if (preset === 'This month')
    return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
  if (preset === 'Last month')
    return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (preset === 'This quarter') {
    // Indian financial quarters: Apr-Jun, Jul-Sep, Oct-Dec, Jan-Mar
    const qStart = m >= 3 ? 3 + Math.floor((m - 3) / 3) * 3 : 0;
    return { from: iso(new Date(y, qStart, 1)), to: iso(new Date(y, qStart + 3, 0)) };
  }
  return financialYear(today);
}

/** This month as "2026-12", and the first and last day of such a month. */
export const thisMonth = () => new Intl.DateTimeFormat('en-CA').format(new Date()).slice(0, 7);
export function monthRange(month: string): Range {
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${new Date(Date.UTC(y!, m!, 0)).getUTCDate()}` };
}
