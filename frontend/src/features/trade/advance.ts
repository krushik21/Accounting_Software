/**
 * Splits what each bill is being settled by into the part paid by earlier advances and the part left
 * for money (and credit). All amounts are in paise. Advances are used on bills in the order given.
 */
export function splitAdvances(
  bills: { id: string; settle: number }[],
  advances: { id: string; use: number }[],
) {
  const left = new Map(bills.map((b) => [b.id, b.settle]));
  const uses: { advanceId: string; billId: string; amount: number }[] = [];
  let unplaced = 0;
  for (const a of advances) {
    let remaining = a.use;
    for (const b of bills) {
      const take = Math.min(remaining, left.get(b.id)!);
      if (take <= 0) continue;
      uses.push({ advanceId: a.id, billId: b.id, amount: take });
      left.set(b.id, left.get(b.id)! - take);
      remaining -= take;
    }
    unplaced += remaining;
  }
  return { uses, left, unplaced };
}
