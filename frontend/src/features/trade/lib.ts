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

/** What a receipt / delivery can still take from an order line: not received yet, and not already moved by a direct bill / invoice. */
export function receivableQty(line: DocLine, field: keyof DocLine): number {
  return Math.max(0, qtyRound(pendingQty(line, field) - num(line.directBilledQty)));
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

/** The day a document was made, as the local calendar date. */
const dayOf = (iso?: string) => (iso ? new Date(iso).toDateString() : '');

/**
 * Why a submitted document cannot be cancelled right now (null when it can), in plain words.
 * Mirrors the server's rules so the button is greyed out with the reason instead of failing on click.
 */
export function cancelBlockReason(kind: { key: string }, d: TradeDoc): string | null {
  const lines = d.items ?? [];
  const any = (f: (l: DocLine) => boolean) => lines.some(f);
  if (kind.key === 'order') {
    if (d.status === 'CLOSED') return 'The order is closed: open it again first';
    if (
      d.status === 'RECEIVED' ||
      d.status === 'PARTIALLY_RECEIVED' ||
      d.status === 'DELIVERED' ||
      d.status === 'PARTIALLY_DELIVERED'
    )
      return 'Goods were already received or delivered against this order';
    if (any((l) => num(l.billedQty) > 0))
      return 'A bill or invoice is raised against this order: cancel it first';
    return null;
  }
  if (kind.key === 'movement') {
    if (any((l) => num(l.returnedQty) > 0)) return 'A return exists: cancel it first';
    if (any((l) => num(l.billedQty) > 0))
      return 'A bill or invoice is raised against it: cancel that first';
    return null;
  }
  if (kind.key === 'invoice') {
    if (num(d.paidAmount) > 0) return 'A payment is recorded against it: cancel the payment first';
    if (any((l) => num(l.debitedQty) > 0 || num(l.creditedQty) > 0))
      return 'A debit or credit note exists against it: cancel the note first';
    if (d.createdAt && dayOf(d.createdAt) !== new Date().toDateString())
      return 'It can be cancelled only on the day it was made. Correct it with a debit or credit note';
    return null;
  }
  return null;
}

/**
 * Words for a receipt / delivery in the return pick-list: how far its life cycle has gone, so an old closed one is
 * easy to tell from a new one. Empty when nothing has been billed yet it still reads "not billed yet".
 */
export function closedLabel(doc: TradeDoc, invoices: TradeDoc[], sales: boolean): string {
  const state = billingState(doc, false);
  if (state === 'none') return 'not billed yet';
  if (state === 'partly') return sales ? 'partly invoiced' : 'partly billed';
  const lineIds = new Set((doc.items ?? []).map((l) => l.id));
  const mine = invoices.filter(
    (i) =>
      isLive(i) &&
      (i.items ?? []).some((l) =>
        lineIds.has(((sales ? l.dlnItemId : l.prItemId) ?? '') as string),
      ),
  );
  const paid = mine.length > 0 && mine.every((i) => num(i.outstandingAmount) <= 0);
  const word = sales ? 'invoiced' : 'billed';
  return paid ? `${word} and ${sales ? 'received' : 'paid'}` : word;
}

/** What can still go back by a return: received (delivered) less returned, less what is already billed (that goes back by a note). */
export function returnableQty(line: DocLine): number {
  return Math.max(0, qtyRound(num(line.qty) - num(line.returnedQty) - num(line.billedQty)));
}

/** True when a receipt / delivery still has goods that a return can take (unbilled and not yet returned). */
export function hasReturnable(d: TradeDoc): boolean {
  return (d.items ?? []).some((l) => returnableQty(l) > 0);
}

/** How much of a receipt / delivery went back by returns or by notes with goods ticked. */
export function returnState(d: TradeDoc): 'none' | 'partly' | 'returned' {
  const lines = d.items ?? [];
  const returned = lines.reduce((n, l) => n + num(l.returnedQty), 0);
  if (returned <= 0) return 'none';
  return lines.every((l) => num(l.returnedQty) >= num(l.qty)) ? 'returned' : 'partly';
}

/**
 * The cash discount a bill still qualifies for on the payment date, in paise: percent of the bill
 * total (GST included). Null when the terms offer none or the days have passed.
 */
export function cashDiscount(
  totalAmount: number,
  invoiceDate: string | undefined,
  paymentDate: string,
  terms?: { discountPercent?: string | number | null; discountDays?: number | null } | null,
): { percent: number; paise: number } | null {
  const percent = Number(terms?.discountPercent ?? 0);
  if (!percent || terms?.discountDays == null || !invoiceDate || !paymentDate) return null;
  const days = (Date.parse(paymentDate.slice(0, 10)) - Date.parse(invoiceDate.slice(0, 10))) / 86400000;
  if (!(days >= 0 && days <= terms.discountDays)) return null;
  return { percent, paise: Math.round((totalAmount * 100 * percent) / 100) };
}
