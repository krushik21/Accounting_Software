/**
 * Notes on one invoice line, quantity returns and rate differences together, can never take off
 * more than the line was billed for.
 */
export function noteValueProblem(c: {
  invoicedAmount: number;
  rate: number;
  /** Quantity taken back by quantity notes, this one included. */
  notedQty: number;
  /** Money taken off by rate-difference notes, this one included. */
  rateAmount: number;
}): string | null {
  const paise = (n: number) => Math.round(n * 100);
  const used = paise(c.notedQty * c.rate) + paise(c.rateAmount);
  if (used <= paise(c.invoicedAmount) + 1) return null;
  return `Notes on this line would come to ${(used / 100).toFixed(2)}, more than the ${c.invoicedAmount.toFixed(2)} billed on it`;
}
