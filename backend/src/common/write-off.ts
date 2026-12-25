/** Kasar and cash discount on one bill: no money, but they settle it. */
export function writeOff(a: { kasarAmount?: unknown; discountAmount?: unknown }): number {
  return Math.round((Number(a.kasarAmount ?? 0) + Number(a.discountAmount ?? 0)) * 100) / 100;
}

/** Totals kept on the receipt / payment itself. */
export function writeOffTotals(lines: { kasarAmount?: number; discountAmount?: number }[]) {
  const sum = (k: 'kasarAmount' | 'discountAmount') =>
    Math.round(lines.reduce((s, l) => s + (l[k] ?? 0) * 100, 0)) / 100;
  return { kasarAmount: sum('kasarAmount'), discountAmount: sum('discountAmount') };
}
