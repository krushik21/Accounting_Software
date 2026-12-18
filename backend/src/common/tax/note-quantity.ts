/**
 * Debit / credit note quantity limit: all notes against one invoice line together may not return
 * more than was invoiced. Pure function; the service supplies the numbers.
 */
export interface NoteQtyCheck {
  requested: number;
  invoiced: number;
  /** Already on other notes (drafts included). */
  alreadyNoted: number;
  /** "Debit note" or "Credit note", for the message. */
  noun: string;
}

const round3 = (n: number) => Math.round(n * 1000 + 1e-9) / 1000;

export function noteQtyProblem(c: NoteQtyCheck): string | null {
  const after = round3(c.alreadyNoted + c.requested);
  if (after <= round3(c.invoiced)) return null;
  const left = Math.max(0, round3(c.invoiced - c.alreadyNoted));
  return `${c.noun} qty ${c.requested} is too much: ${c.invoiced} was invoiced and ${c.alreadyNoted} is already on other notes, so only ${left} is left`;
}
