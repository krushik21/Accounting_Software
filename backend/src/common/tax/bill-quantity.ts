/**
 * Bill quantity matching: a supplier bill line may not claim more than was received (or, with no
 * receipt, ordered). A small tolerance (company setting, percent) covers real-world shortfalls,
 * e.g. fabric length differences. Pure function; the service supplies the numbers.
 */
export interface BillQtyCheck {
  /** Qty the bill line wants. */
  requested: number;
  /** Received (minus returned) for a receipt line, or ordered for a PO line. */
  available: number;
  /** Already billed on other invoices (drafts included). */
  alreadyBilled: number;
  tolerancePercent: number;
  /** Words for the message: "received" or "ordered". */
  basis: 'received' | 'delivered' | 'ordered';
}

const round3 = (n: number) => Math.round(n * 1000 + 1e-9) / 1000;

/** Null when the line is fine, else the message to show. */
export function billQtyProblem(c: BillQtyCheck): string | null {
  const limit = round3(c.available * (1 + c.tolerancePercent / 100));
  const after = round3(c.alreadyBilled + c.requested);
  if (after <= limit) return null;
  const left = Math.max(0, round3(limit - c.alreadyBilled));
  const tol = c.tolerancePercent > 0 ? ` (including ${c.tolerancePercent}% tolerance)` : '';
  return `Billed qty ${after} is more than the ${c.basis} qty ${c.available}${tol}; only ${left} is left to bill`;
}
