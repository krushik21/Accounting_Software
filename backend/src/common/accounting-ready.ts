/**
 * A draft invoice or note is only created once accounting (ERPNext) can price it, because the GST
 * and the total on the draft come from accounting. These helpers name what is not set up there yet.
 */
export interface ErpLinked {
  label: string;
  name: string;
  erpName: string | null | undefined;
}

export function notInAccountingYet(parts: ErpLinked[]): string[] {
  return parts.filter((p) => !p.erpName).map((p) => `${p.label} "${p.name}"`);
}

export function notInAccountingMessage(missing: string[]): string {
  return `${missing.join(', ')} not set up in accounting yet, so the GST cannot be worked out. Wait for it to finish syncing (or retry its sync in Masters), then create this again.`;
}

/** Shown when someone tries to submit a draft that accounting has not confirmed. */
export const DRAFT_NOT_CONFIRMED =
  'Accounting has not confirmed this draft, so its GST is not final. It cannot be submitted.';
