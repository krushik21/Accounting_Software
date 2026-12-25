'use client';

import { useMemo, useState } from 'react';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/lib/currency';
import { isMoneyText } from '@/lib/money';
import { scrollToFirstProblem } from '@/lib/form-errors';
import { ApiClientError } from '@/services/api/api-error';
import type { DocKind } from '../config';
import { useSaveDoc } from '../hooks';
import {
  closedLabel,
  hasReturnable,
  isLive,
  isPositiveQty,
  num,
  partyOf,
  pendingQty,
  returnableQty,
  todayIso,
} from '../lib';
import { useSourceDocs } from '../lookups';
import type { DocLine, TradeDoc } from '../types';

/** Returns and debit / credit notes: pick the document being corrected, then say how much of each line. */
export function SourceDocForm({
  kind,
  open,
  onClose,
  editing,
}: {
  kind: DocKind;
  open: boolean;
  onClose: () => void;
  /** A draft return being corrected: the form starts with its values and saves over it. */
  editing?: TradeDoc;
}) {
  const side = kind.side;
  const purchase = side === 'purchase';
  const isReturn = kind.key === 'return';
  const sources = useSourceDocs(side, isReturn ? 'movement' : 'invoice');
  const create = useSaveDoc(kind, editing?.id);
  const invoices = useSourceDocs(side, 'invoice', isReturn);
  const [goodsBack, setGoodsBack] = useState<Record<string, string>>({});

  // a rate difference or claim is money only: a quantity it applies to and the difference per unit
  const [rateOnly, setRateOnly] = useState(false);
  const [rates, setRates] = useState<Record<string, string>>({});

  const sourceLabel = isReturn
    ? purchase
      ? 'Purchase receipt'
      : 'Delivery note'
    : purchase
      ? 'Purchase bill'
      : 'Sales invoice';
  const sourceKey = isReturn
    ? purchase
      ? 'purchaseReceiptId'
      : 'deliveryNoteId'
    : purchase
      ? 'purchaseInvoiceId'
      : 'salesInvoiceId';
  const lineKey = isReturn
    ? purchase
      ? 'prItemId'
      : 'dlnItemId'
    : purchase
      ? 'piItemId'
      : 'siItemId';
  const doneField: keyof DocLine = isReturn
    ? 'returnedQty'
    : purchase
      ? 'debitedQty'
      : 'creditedQty';
  const dateKey = isReturn ? 'returnDate' : 'postingDate';

  const e0 = editing as (TradeDoc & Record<string, unknown>) | undefined;
  const [sourceId, setSourceId] = useState(
    e0 ? (((e0.purchaseReceipt ?? e0.deliveryNote) as { id: string } | undefined)?.id ?? '') : '',
  );
  const [date, setDate] = useState(e0 ? (e0.returnDate ?? todayIso()).slice(0, 10) : todayIso());
  const [reason, setReason] = useState(e0?.reason ?? '');
  const [qtys, setQtys] = useState<Record<string, string>>(
    e0
      ? Object.fromEntries(
          (e0.items ?? []).map((l) => [
            String((l as unknown as Record<string, string>)[lineKey]),
            String(num(l.qty)),
          ]),
        )
      : {},
  );
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [serverError, setServerError] = useState<ApiClientError | null>(null);

  // A return takes back goods that are not billed yet; billed goods go back through a note (goods ticked on it).
  const list = useMemo(
    () => (sources.data ?? []).filter((d) => isLive(d) && (!isReturn || hasReturnable(d))),
    [sources.data, isReturn],
  );
  const hiddenBilled = isReturn
    ? (sources.data ?? []).filter((d) => isLive(d) && !hasReturnable(d)).length
    : 0;
  const pendingOf = (l: DocLine) => (isReturn ? returnableQty(l) : pendingQty(l, doneField));
  const source = list.find((s) => s.id === sourceId);
  const lines = source?.items ?? [];

  const submit: React.FormEventHandler = (e) => {
    e.preventDefault();
    setServerError(null);
    const errors: Record<string, string> = {};
    if (!sourceId) errors.source = `Select the ${sourceLabel.toLowerCase()}`;
    if (!date) errors.date = 'Enter the date';
    const items: Record<string, unknown>[] = [];
    for (const l of lines) {
      const text = (qtys[l.id] ?? '').trim();
      const rate = (rates[l.id] ?? '').trim();
      if (rateOnly) {
        if (!rate && !text) continue;
        const qty = text || String(num(l.qty));
        if (!isPositiveQty(qty)) errors[l.id] = 'Enter a quantity above 0 (up to 3 decimals)';
        else if (Number(qty) > num(l.qty)) errors[l.id] = `Only ${num(l.qty)} is on this line`;
        else if (!isMoneyText(rate) || !(Number(rate) > 0))
          errors[l.id] = 'Enter the difference per unit, like 2 or 2.50';
        else items.push({ [lineKey]: l.id, qty: Number(qty), rate: Number(rate) });
        continue;
      }
      if (!text) continue;
      const pend = pendingOf(l);
      if (!isPositiveQty(text)) errors[l.id] = 'Enter a quantity above 0 (up to 3 decimals)';
      else if (Number(text) > pend)
        errors[l.id] = `Only ${pend} can still be ${isReturn ? 'returned' : 'adjusted'}`;
      else {
        const back = (goodsBack[l.id] ?? '').trim();
        if (back && !isPositiveQty(back))
          errors[l.id] =
            'Goods sent back: enter a quantity above 0 (up to 3 decimals), or leave it empty';
        else if (back && Number(back) > Number(text))
          errors[l.id] =
            `Goods ${purchase ? 'sent back' : 'that came back'} cannot be more than the note quantity (${text})`;
        else
          items.push({
            [lineKey]: l.id,
            qty: Number(text),
            ...(back ? { goodsBackQty: Number(back) } : {}),
          });
      }
    }
    if (sourceId && items.length === 0 && Object.keys(errors).length === 0)
      errors.lines = rateOnly
        ? 'Enter the difference on at least one line'
        : 'Enter a quantity for at least one line';
    setErrs(errors);
    if (Object.keys(errors).length) {
      scrollToFirstProblem();
      return;
    }
    create.mutate(
      {
        [sourceKey]: sourceId,
        [dateKey]: date,
        reason: reason.trim() || undefined,
        ...(rateOnly ? { rateOnly: true } : {}),
        items,
      },
      {
        onSuccess: onClose,
        onError: (er) => setServerError(er instanceof ApiClientError ? er : null),
      },
    );
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      isDirty={dirty}
      size="xl"
      title={
        editing
          ? `Edit ${kind.label.toLowerCase()} ${editing.code}`
          : `New ${kind.label.toLowerCase()}`
      }
      description={kind.help}
    >
      <DrawerForm
        onSubmit={submit}
        body={
          <>
            <ErrorBanner error={serverError} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={sourceLabel} htmlFor="source" required error={errs.source}>
                <Select
                  id="source"
                  value={sourceId}
                  onChange={(e) => {
                    setSourceId(e.target.value);
                    setQtys({});
                    setGoodsBack({});
                    setRates({});
                    setErrs({});
                    setDirty(true);
                  }}
                >
                  <option value="">Select {sourceLabel.toLowerCase()}</option>
                  {list.map((s) => {
                    const tag = isReturn ? closedLabel(s, invoices.data ?? [], !purchase) : '';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.code}
                        {s.billNo ? ` (${s.billNo})` : ''}
                        {tag ? ` · ${tag}` : ''} · {partyOf(s)}
                      </option>
                    );
                  })}
                </Select>
              </FormField>
              <FormField label="Date" htmlFor="date" required error={errs.date}>
                <Input
                  id="date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setErrs((p) => ({ ...p, date: '' }));
                    setDirty(true);
                  }}
                />
              </FormField>
            </div>
            {isReturn && hiddenBilled > 0 ? (
              <p className="text-xs text-slate-500">
                {hiddenBilled} {purchase ? 'receipt' : 'delivery note'}
                {hiddenBilled > 1 ? 's are' : ' is'} not listed because{' '}
                {hiddenBilled > 1 ? 'they are' : 'it is'} fully {purchase ? 'billed' : 'invoiced'}.
                If goods went back on {hiddenBilled > 1 ? 'those' : 'that one'}, raise a{' '}
                {purchase ? 'debit' : 'credit'} note and tick the goods on it.
              </p>
            ) : null}
            {isReturn && source && lines.some((l) => num(l.billedQty) > 0) ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Part of {source.code} is already {purchase ? 'billed' : 'invoiced'}: only the
                unbilled quantity can be returned here. For the billed part, raise a{' '}
                {purchase ? 'debit' : 'credit'} note and tick the goods on it.
              </p>
            ) : null}
            {!isReturn ? (
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={rateOnly}
                  onChange={(e) => {
                    setRateOnly(e.target.checked);
                    setQtys({});
                    setGoodsBack({});
                    setRates({});
                    setErrs({});
                    setDirty(true);
                  }}
                />
                <span>
                  Rate difference or claim only
                  <span className="block text-xs text-slate-500">
                    Money is reduced; no quantity is returned and stock does not move.
                  </span>
                </span>
              </label>
            ) : null}
            <FormField label="Reason" htmlFor="reason">
              <Textarea
                id="reason"
                value={reason}
                maxLength={500}
                onChange={(e) => {
                  setReason(e.target.value);
                  setDirty(true);
                }}
              />
            </FormField>

            {source ? (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-800">
                  {rateOnly
                    ? `Lines of ${source.code}: enter the difference per unit on the lines you want to correct`
                    : `Lines of ${source.code}: type a quantity only for the lines you want to ${isReturn ? 'return' : 'correct'}`}
                </h3>
                {errs.lines ? <p className="text-xs text-red-600">{errs.lines}</p> : null}
                {lines.map((l) => {
                  const pend = pendingOf(l);
                  return (
                    <div
                      key={l.id}
                      className="grid items-center gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]"
                    >
                      <div className="text-sm">
                        <p className="font-medium text-slate-800">
                          {l.item.itemCode} · {l.item.itemName}
                        </p>
                        <p className="text-xs text-slate-500">
                          Qty {String(l.qty)} {l.uom.name} ·{' '}
                          {rateOnly
                            ? `billed at ${formatINR(num(l.rate))}`
                            : `can still ${isReturn ? 'return' : 'adjust'} ${pend}`}
                        </p>
                        {rateOnly && Number(rates[l.id]) > 0 ? (
                          <p className="text-xs font-medium text-slate-700">
                            Reduces {formatINR(Number(rates[l.id]) * Number(qtys[l.id] || num(l.qty)))}{' '}
                            before GST
                          </p>
                        ) : null}
                        {errs[l.id] ? <p className="text-xs text-red-600">{errs[l.id]}</p> : null}
                      </div>
                      <div className="space-y-2">
                        <Input
                          aria-label={`Quantity for ${l.item.itemName}`}
                          inputMode="decimal"
                          disabled={!rateOnly && pend <= 0}
                          placeholder={
                            rateOnly
                              ? `Quantity (all ${num(l.qty)})`
                              : pend <= 0
                                ? 'Nothing left'
                                : `up to ${pend}`
                          }
                          value={qtys[l.id] ?? ''}
                          onChange={(e) => {
                            setQtys((p) => ({ ...p, [l.id]: e.target.value }));
                            setErrs((p) => ({ ...p, [l.id]: '', lines: '' }));
                            setDirty(true);
                          }}
                        />
                        {rateOnly ? (
                          <Input
                            aria-label={`Difference per unit for ${l.item.itemName}`}
                            inputMode="decimal"
                            placeholder="Difference per unit (₹)"
                            value={rates[l.id] ?? ''}
                            onChange={(e) => {
                              setRates((p) => ({ ...p, [l.id]: e.target.value }));
                              setErrs((p) => ({ ...p, [l.id]: '', lines: '' }));
                              setDirty(true);
                            }}
                          />
                        ) : null}
                        {!isReturn &&
                        !rateOnly &&
                        ((purchase ? l.prItemId : l.dlnItemId) ||
                          (source?.warehouseId && l.item.itemType === 'GOODS')) ? (
                          <Input
                            aria-label={`Goods ${purchase ? 'sent back' : 'that came back'} for ${l.item.itemName}`}
                            inputMode="decimal"
                            placeholder={
                              purchase ? 'Goods sent back (optional)' : 'Goods came back (optional)'
                            }
                            title={
                              purchase
                                ? 'Of the quantity above, how much physically went back to the supplier. It leaves your stock when the note is submitted.'
                                : 'Of the quantity above, how much physically came back from the customer. It goes back into your stock when the note is submitted.'
                            }
                            value={goodsBack[l.id] ?? ''}
                            onChange={(e) => {
                              setGoodsBack((p) => ({ ...p, [l.id]: e.target.value }));
                              setErrs((p) => ({ ...p, [l.id]: '', lines: '' }));
                              setDirty(true);
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </section>
            ) : null}
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            submitLabel="Save as draft"
            isSubmitting={create.isPending}
            problems={[...new Set(Object.values(errs).filter(Boolean))]}
          />
        }
      />
    </Drawer>
  );
}
