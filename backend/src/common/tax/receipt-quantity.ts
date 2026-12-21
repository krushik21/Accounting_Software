/**
 * Receipt quantity matching: goods received against a purchase order line may not exceed what is
 * still pending, plus a small company tolerance (percent) for real-world over-delivery
 * (fabric length, weight). Pure function; the service supplies the numbers.
 */
export interface ReceiptQtyCheck {
  /** Qty this receipt line brings in. */
  requested: number;
  /** Qty ordered on the PO line. */
  ordered: number;
  /** Already received on submitted receipts plus on other draft receipts. */
  alreadyTaken: number;
  tolerancePercent: number;
  /** Wording: goods coming in (default) or going out. */
  verb?: 'Receiving' | 'Delivering';
}

const round3 = (n: number) => Math.round(n * 1000 + 1e-9) / 1000;

/** Null when fine, else the message to show. */
export function receiptQtyProblem(c: ReceiptQtyCheck): string | null {
  const limit = round3(c.ordered * (1 + c.tolerancePercent / 100));
  const after = round3(c.alreadyTaken + c.requested);
  if (after <= limit) return null;
  const left = Math.max(0, round3(limit - c.alreadyTaken));
  const tol = c.tolerancePercent > 0 ? ` (including ${c.tolerancePercent}% tolerance)` : '';
  return `${c.verb ?? 'Receiving'} ${after} in total is more than the ordered qty ${c.ordered}${tol}; only ${left} is still pending`;
}
