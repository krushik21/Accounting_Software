import type { DocKind } from './config';
import type { DocLine, TradeDoc } from './types';

export const num = (v: number | string | null | undefined): number => Number(v ?? 0) || 0;

/** Quantities have up to 3 decimals; trim float noise from subtractions. */
export const qtyRound = (n: number): number => Math.round(n * 1000) / 1000;

export function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function partyOf(d: TradeDoc): string {
  const p = d.supplier ?? d.customer;
  return p ? `${p.name ?? ''}${p.code ? ` (${p.code})` : ''}` : '—';
}

export function docDate(d: TradeDoc, kind: DocKind): string | undefined {
  return d[kind.dateField] as string | undefined;
}

export function docAmount(d: TradeDoc): number {
  return num(d.totalAmount ?? d.amount);
}

/** Invoices and notes get their GST from accounting; a draft it has not confirmed must not be submitted. */
export function draftNeedsAccounting(kindKey: string, d: TradeDoc): boolean {
  return (
    d.status === 'DRAFT' &&
    (kindKey === 'invoice' || kindKey === 'note') &&
    d.syncStatus !== undefined &&
    d.syncStatus !== 'SUCCESS'
  );
}

/** Drafts can be deleted (orders, receipts, deliveries, returns, invoices, notes); posted ones are cancelled. */
export const canDeleteDraft = (kindKey: string, d: TradeDoc) =>
  d.status === 'DRAFT' && ['order', 'movement', 'return', 'invoice', 'note'].includes(kindKey);

/** Invoices and notes are also drafts in accounting; the other documents live only in this app. */
export const draftIsInAccounting = (kindKey: string) => kindKey === 'invoice' || kindKey === 'note';

/** A document that has left DRAFT and is not cancelled has been "submitted" (it counts in books or stock). */
export const isLive = (d: TradeDoc) => d.status !== 'DRAFT' && d.status !== 'CANCELLED';

/** How much of a line is still open to be copied into the next document. */
export function pendingQty(line: DocLine, field: keyof DocLine): number {
  return qtyRound(num(line.qty) - num(line[field] as number | string | undefined));
}

export function isPositiveQty(text: string): boolean {
  return /^\d{1,11}(\.\d{1,3})?$/.test(text.trim()) && Number(text) > 0;
}

export function isRate(text: string): boolean {
  return /^\d{1,11}(\.\d{1,2})?$/.test(text.trim());
}

/** What can still be billed on a line; `netOfReturns` also takes off what was sent back (sales). */
export function billableQty(l: DocLine, netOfReturns = false): number {
  return Math.max(
    0,
    qtyRound(num(l.qty) - num(l.billedQty) - (netOfReturns ? num(l.returnedQty) : 0)),
  );
}

/** How far an order / receipt / delivery has been billed: nothing yet, some of it, or all of it. */
export function billingState(d: TradeDoc, netOfReturns = false): 'none' | 'partly' | 'billed' {
  const lines = d.items ?? [];
  if (!lines.length) return 'none';
  const billed = lines.reduce((s, l) => s + num(l.billedQty), 0);
  if (billed <= 0) return 'none';
  return lines.every((l) => billableQty(l, netOfReturns) <= 0) ? 'billed' : 'partly';
}

/** True when some line still has quantity that no bill / invoice (even a draft) has taken. */
export function hasUnbilled(d: TradeDoc, netOfReturns = false): boolean {
  return (d.items ?? []).some((l) => billableQty(l, netOfReturns) > 0);
}
