'use client';

import { IconButton } from '@/components/ui/icon-button';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type { Item } from '@/features/items/types/items.types';

/** Stock shown under a line. `strict` (deliveries): more than is there is an error, not a hint. */
export interface StockHint {
  /** Stock for this line, or null while it is not known (no item yet, or no warehouse chosen). */
  available: (l: FormLine) => number | null;
  /** Where the stock is counted, e.g. "Main warehouse" or "all warehouses". */
  where: string;
  strict: boolean;
}

/** Plain words for a line that asks for more than the warehouse holds. */
export function stockShortText(have: number, where: string): string {
  return have <= 0
    ? `None in stock in ${where}. Remove this line, or receive the goods first.`
    : `Only ${have} in stock in ${where}. Lower the quantity to ${have} or less.`;
}

export function stockNote(
  hint: StockHint,
  l: FormLine,
  unit: string,
): { text: string; tone: 'ok' | 'warn' | 'error' } | null {
  const have = hint.available(l);
  if (have == null) return null;
  const qty = Number(l.qty);
  if (Number.isFinite(qty) && qty > have && l.qty.trim() !== '') {
    return hint.strict
      ? {
          text:
            have <= 0
              ? `None in stock in ${hint.where}`
              : `Only ${have} ${unit} in stock in ${hint.where}`,
          tone: 'error',
        }
      : {
          text: `Only ${have} ${unit} in stock now (${hint.where}). You can still take the order and deliver once the goods arrive.`,
          tone: 'warn',
        };
  }
  return { text: `In stock: ${have} ${unit} (${hint.where})`, tone: 'ok' };
}

export interface FormLine {
  key: string;
  itemId: string;
  uomId: string;
  qty: string;
  rate: string;
  lotNumber: string;
  /** Ids that tie this line to the order / receipt / delivery line it was copied from. */
  links: Record<string, string>;
  /** Most that can still be entered, when copied from a source line. */
  max?: number;
  /** Purchase bill: what was kept after returns; entering more shows a note (the supplier's bill decides). */
  soft?: number;
  /** The rate on the order / receipt / delivery line this was copied from. */
  srcRate?: string;
  error?: string;
}

let counter = 0;
export const newKey = () => `l${(counter += 1)}`;

export function blankLine(): FormLine {
  return { key: newKey(), itemId: '', uomId: '', qty: '', rate: '', lotNumber: '', links: {} };
}

export function LinesEditor({
  lines,
  onChange,
  items,
  uoms,
  side,
  showLot,
  lockedItems,
  stock,
}: {
  lines: FormLine[];
  onChange: (lines: FormLine[]) => void;
  items: Item[];
  uoms: { id: string; name: string }[];
  side: 'purchase' | 'sales';
  /** Goods movements record a lot / batch number for lot-tracked items. */
  showLot?: boolean;
  /** Lines copied from a source cannot swap the item (but can lower the quantity). */
  lockedItems?: boolean;
  /** Shows how much stock there is under each line (sales orders and deliveries). */
  stock?: StockHint;
}) {
  const patch = (key: string, p: Partial<FormLine>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...p, error: undefined } : l)));

  const pickItem = (key: string, itemId: string) => {
    const it = items.find((i) => i.id === itemId);
    const rate = side === 'purchase' ? it?.standardBuyingRate : it?.standardSellingRate;
    patch(key, { itemId, uomId: it?.stockUom.id ?? '', rate: rate != null ? String(rate) : '' });
  };

  return (
    <div className="space-y-2">
      <div className="hidden gap-2 text-xs font-medium text-slate-500 sm:grid sm:grid-cols-[minmax(0,3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_2.25rem]">
        <span>Item</span>
        <span>Unit</span>
        <span>Quantity</span>
        <span>Rate (₹)</span>
        <span />
      </div>
      {lines.map((l) => {
        const it = items.find((i) => i.id === l.itemId);
        return (
          <div key={l.key} className="rounded-lg border border-slate-200 p-2">
            <div className="grid items-start gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_2.25rem]">
              <Select
                aria-label="Item"
                value={l.itemId}
                disabled={lockedItems}
                onChange={(e) => pickItem(l.key, e.target.value)}
              >
                <option value="">Select item</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.itemCode} · {i.itemName}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Unit"
                value={l.uomId}
                disabled={lockedItems}
                onChange={(e) => patch(l.key, { uomId: e.target.value })}
              >
                <option value="">Unit</option>
                {uoms.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
              <Input
                aria-label="Quantity"
                inputMode="decimal"
                placeholder={l.max != null ? `max ${l.max}` : 'Quantity'}
                value={l.qty}
                onChange={(e) => patch(l.key, { qty: e.target.value })}
              />
              <Input
                aria-label="Rate"
                inputMode="decimal"
                placeholder="Rate"
                value={l.rate}
                onChange={(e) => patch(l.key, { rate: e.target.value })}
              />
              <IconButton
                variant="danger"
                label="Remove line"
                icon={Trash2}
                disabled={lines.length === 1}
                onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
                className="sm:justify-self-end"
              />
            </div>
            {showLot && it?.trackLots && !l.links.prItemId && !l.links.dlnItemId ? (
              <Input
                className="mt-2"
                aria-label="Lot number"
                placeholder="Lot / batch number (this item is lot-tracked)"
                value={l.lotNumber}
                onChange={(e) => patch(l.key, { lotNumber: e.target.value })}
              />
            ) : null}
            {(() => {
              const note =
                stock && l.itemId && l.uomId
                  ? stockNote(stock, l, uoms.find((u) => u.id === l.uomId)?.name ?? '')
                  : null;
              return note && !l.error ? (
                <p
                  className={`mt-1 text-xs ${
                    note.tone === 'error'
                      ? 'text-red-600'
                      : note.tone === 'warn'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                  }`}
                >
                  {note.text}
                </p>
              ) : null;
            })()}
            {!l.error &&
            l.srcRate &&
            l.rate.trim() !== '' &&
            Number(l.rate) !== Number(l.srcRate) ? (
              <p className="mt-1 text-xs text-amber-700">
                Rate is {l.rate} but the order / receipt said {l.srcRate}. Check it is intended.
              </p>
            ) : null}
            {!l.error && l.soft != null && Number(l.qty) > l.soft ? (
              <p className="mt-1 text-xs text-amber-700">
                {Math.round(((l.max ?? 0) - l.soft) * 1000) / 1000} were already returned. Enter
                more than {l.soft} only if the supplier&apos;s bill says so, then raise a debit
                note.
              </p>
            ) : null}
            {l.error ? <p className="mt-1 text-xs text-red-600">{l.error}</p> : null}
          </div>
        );
      })}
      {lockedItems ? null : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...lines, blankLine()])}
        >
          <Plus className="h-4 w-4" />
          Add line
        </Button>
      )}
    </div>
  );
}

/** Checks every line; returns the lines with `error` set and whether all are fine. */
export function checkLines(
  lines: FormLine[],
  opts: {
    needRate: boolean;
    needLot?: (itemId: string, line: FormLine) => boolean;
    /** Deliveries: a line may not ask for more than this (null = not known). */
    maxStock?: (l: FormLine) => { have: number | null; where: string };
  },
): { lines: FormLine[]; ok: boolean } {
  let ok = true;
  const out = lines.map((l) => {
    let error: string | undefined;
    if (!l.itemId) error = 'Select an item';
    else if (!l.uomId) error = 'Select a unit';
    else if (!/^\d{1,11}(\.\d{1,3})?$/.test(l.qty.trim()) || Number(l.qty) <= 0)
      error = 'Quantity must be more than 0 (up to 3 decimals)';
    else if (l.max != null && Number(l.qty) > l.max) error = `Only ${l.max} is still pending`;
    else if (
      opts.maxStock &&
      (() => {
        const m = opts.maxStock(l);
        return m.have != null && Number(l.qty) > m.have;
      })()
    )
      error = stockShortText(opts.maxStock(l).have ?? 0, opts.maxStock(l).where);
    else if (opts.needRate && !/^\d{1,11}(\.\d{1,2})?$/.test(l.rate.trim()))
      error = 'Enter the rate (up to 2 decimals)';
    else if (opts.needLot?.(l.itemId, l) && !l.lotNumber.trim())
      error = 'This item is lot-tracked: enter the lot number';
    if (error) ok = false;
    return { ...l, error };
  });
  return { lines: out, ok };
}
