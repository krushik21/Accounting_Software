'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type { Item } from '@/features/items/types/items.types';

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
      <div className="hidden gap-2 text-xs font-medium text-slate-500 sm:grid sm:grid-cols-[minmax(0,3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_2rem]">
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
            <div className="grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_2rem]">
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
                placeholder={l.max != null ? `max ${l.max}` : 'Qty'}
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
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Remove line"
                disabled={lines.length === 1}
                onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            {showLot && it?.trackLots ? (
              <Input
                className="mt-2"
                aria-label="Lot number"
                placeholder="Lot / batch number (this item is lot-tracked)"
                value={l.lotNumber}
                onChange={(e) => patch(l.key, { lotNumber: e.target.value })}
              />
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
  opts: { needRate: boolean; needLot?: (itemId: string) => boolean },
): { lines: FormLine[]; ok: boolean } {
  let ok = true;
  const out = lines.map((l) => {
    let error: string | undefined;
    if (!l.itemId) error = 'Select an item';
    else if (!l.uomId) error = 'Select a unit';
    else if (!/^\d{1,11}(\.\d{1,3})?$/.test(l.qty.trim()) || Number(l.qty) <= 0)
      error = 'Quantity must be more than 0 (up to 3 decimals)';
    else if (l.max != null && Number(l.qty) > l.max) error = `Only ${l.max} is still pending`;
    else if (opts.needRate && !/^\d{1,11}(\.\d{1,2})?$/.test(l.rate.trim()))
      error = 'Enter the rate (up to 2 decimals)';
    else if (opts.needLot?.(l.itemId) && !l.lotNumber.trim())
      error = 'This item is lot-tracked: enter the lot number';
    if (error) ok = false;
    return { ...l, error };
  });
  return { lines: out, ok };
}
